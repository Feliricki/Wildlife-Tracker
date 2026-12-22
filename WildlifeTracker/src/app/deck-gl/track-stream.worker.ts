/// <reference lib="webworker" />

import * as signalR from '@microsoft/signalr';
import { MessagePackHubProtocol } from '@microsoft/signalr-protocol-msgpack';
import * as msgPack from '@msgpack/msgpack';
import { isDevMode } from '@angular/core';
import type { TypedArray } from '@loaders.gl/schema';
import { PointLod } from './point-lod';
import { encodeTrackChunk } from './track-encoder';
import type { StreamErrorReason, TrackChunk, TrackSegment, WorkerRequest, WorkerResponse } from './track-types';

let hubConnection: signalR.HubConnection | null = null;
// Remembers which map cells the dots seen so far occupy, across all the chunks of a request.
const lod = new PointLod();
let streamSubscription: signalR.ISubscription<unknown> | null = null;

addEventListener('message', ({ data }: MessageEvent<WorkerRequest>) => {
  switch (data.type) {
    case 'Stream':
      lod.reset();
      void startStream(data.request, data.accessToken);
      break;
    case 'Cleanup':
      lod.reset();
      void disconnect();
      break;
  }
});

function reply(message: WorkerResponse, transfer: ArrayBufferLike[] = []): void {
  postMessage(message, transfer as Transferable[]);
}

async function disconnect(): Promise<void> {
  streamSubscription?.dispose();
  streamSubscription = null;

  const connection = hubConnection;
  hubConnection = null;
  try {
    await connection?.stop();
  } catch (error) {
    console.warn('Error stopping the hub connection:', error);
  }
}

async function startStream(request: Extract<WorkerRequest, { type: 'Stream' }>['request'], accessToken?: string): Promise<void> {
  try {
    await disconnect();
    // Brief delay to ensure server-side cleanup
    await new Promise(resolve => setTimeout(resolve, 100));

    const connection = new signalR.HubConnectionBuilder()
      .configureLogging(signalR.LogLevel.Debug)
      .withUrl(hubUrl(), connectionOptions(accessToken))
      .withHubProtocol(new MessagePackHubProtocol())
      // Don't add withStatefulReconnect(): the server then pauses whenever 100 KB is unacknowledged,
      // and acks are sent once a second, so streaming drops to about one chunk per second.
      .build();
    hubConnection = connection;
    await connection.start();

    // Chunks finish encoding asynchronously, so "StreamEnded" has to wait for the last one.
    let pendingChunks = Promise.resolve();

    streamSubscription = connection.stream<TypedArray>('StreamTracks', request).subscribe({
      next: payload => {
        const chunk = parseChunk(msgPack.decode(payload) as unknown[]);
        pendingChunks = pendingChunks
          .then(() => {
            const encoded = encodeTrackChunk(chunk, lod);
            if (encoded !== null) reply(encoded[0], encoded[1]);
          })
          .catch((err: unknown) => console.error('Failed to process chunk:', err));
      },
      complete: () => {
        void pendingChunks.then(() => reply({ type: 'StreamEnded' }));
      },
      error: (err: unknown) => {
        console.error('Stream error:', err);
        void disconnect();
        reply({ type: 'StreamError', ...classify(err, 'server') });
      },
    });
  } catch (error) {
    console.error('Connection setup error:', error);
    await disconnect();
    reply({ type: 'StreamError', ...classify(error, 'connection') });
  }
}

/**
 * Sorts a failure into something the interface can explain. The hub passes on the text of a HubException
 * (a request it rejected on purpose); anything else it reports only as an unexpected error.
 */
function classify(error: unknown, fallback: 'connection' | 'server'): { reason: StreamErrorReason; detail?: string } {
  const text = error instanceof Error ? error.message : String(error);
  if (/not authorized|unauthorized|forbidden|\b40[13]\b/i.test(text)) return { reason: 'unauthorized' };
  const rejected = /HubException: (.+)$/s.exec(text);
  if (rejected) return { reason: 'rejected', detail: rejected[1].trim() };
  return { reason: fallback };
}

function hubUrl(): string {
  return isDevMode()
    // The dev server proxies /api, so use whatever address the page itself was opened from.
    ? `${self.location.origin}/api/MoveBank-Hub`
    : 'https://api.wildlife-tracker.com/api/MoveBank-Hub';
}

function connectionOptions(accessToken?: string): signalR.IHttpConnectionOptions {
  const options: signalR.IHttpConnectionOptions = { withCredentials: false };
  if (accessToken) {
    options.accessTokenFactory = () => accessToken;
    // Long polling sends the token as a header. WebSockets and SSE would put it in the URL, where logs record it.
    options.transport = signalR.HttpTransportType.LongPolling;
  }
  return options;
}

// The hub serializes with MessagePack using array keys, so every object arrives as a positional array:
// chunk = [features, individualLocalIdentifier, count, index, totalSegments]
// feature = [type, geometry, properties]; geometry = [type, coordinates]
function parseChunk(message: unknown[]): TrackChunk {
  const features = message[0] as unknown[][];
  return {
    segments: features.map(parseSegment),
    individualLocalIdentifier: message[1] as string,
    totalSegments: (message[4] as number | undefined) ?? 0,
  };
}

function parseSegment(feature: unknown[]): TrackSegment {
  const geometry = feature[1] as unknown[];
  const properties = feature[2] as (number | null)[];

  return {
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: geometry[1] as number[][] },
    properties: {
      sourceTimestamp: properties[0] as number,
      destinationTimestamp: properties[1] as number,
      distanceKm: properties[2] as number,
      distanceTravelledKm: properties[3] as number,
      // Null when the study doesn't record them; a number so the binary conversion keeps the column.
      altitudeM: properties[4] ?? NaN,
      groundSpeedMs: properties[5] ?? NaN,
    },
  };
}
