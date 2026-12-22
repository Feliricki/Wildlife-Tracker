# [Wildlife Tracker](https://wildlife-tracker.com)

A full-stack web application that fetches and visualizes animal tracking data from [MoveBank.org](https://www.movebank.org). The application provides an interface for searching specific studies and displays the corresponding location data on an interactive 3D map.

* **Live Site:** [wildlife-tracker.com](https://wildlife-tracker.com)
* **Data Source:** [MoveBank.org](https://www.movebank.org)

---

![Wildlife Tracker Demonstration](/assets/1080p_demo.gif)

## Technical Features

This project was built to demonstrate proficiency in full-stack development, with a focus on performance, modularity, and real-time data handling.

* **High-Performance WebGL Rendering:** To visualize large geospatial datasets, the application uses **deck.gl** to render data as a WebGL overlay on top of the selected base map, ensuring a smooth and interactive user experience.

* **Optimized Front-End Performance:** To prevent UI blocking when processing large volumes of data, the application offloads data filtering and processing from the main thread to a dedicated **Web Worker**.

* **Mapbox GL Base Map:** The map is Mapbox GL v3 with selectable dark and light styles, terrain and labels; deck.gl draws the tracks on top of it.

* **Real-Time Data Streaming:** A persistent, real-time connection between the client and server is established using **SignalR**. To minimize latency and payload size, communication is serialized using the efficient **MessagePack** binary format.

* **Secure API and Authentication:** The back-end is secured using **JWT-based authentication** managed by ASP.NET Core Identity. Custom middleware is also implemented to append security headers (`X-Frame-Options`, `Content-Security-Policy`, etc.) to HTTP responses, mitigating common web vulnerabilities.

* **Cloud-Based Configuration:** The API integrates with **AWS Secrets Manager** for secure runtime management of application secrets and credentials, avoiding the need to store sensitive information in the repository.

## Technology Stack

### Back-End

* **Framework:** ASP.NET Core 10 Web API
* **Database:** Entity Framework Core & SQL Server
* **Authentication:** ASP.NET Core Identity (JWT Bearer)
* **Real-time Communication:** SignalR, MessagePack
* **Cloud Services:** AWS SDK for .NET (Secrets Manager)
* **API Documentation:** Swashbuckle (Swagger)
* **Additional Libraries:** Mapster, CsvHelper

### Front-End

* **Framework:** Angular
* **Mapping & Visualization:** Mapbox GL, deck.gl
* **UI Components:** Tailwind CSS, Spartan UI (on Angular CDK), Lucide icons
* **Asynchronous Operations:** RxJS
* **Build Tools:** Angular CLI, TypeScript

## Running Locally

Prerequisites: [.NET 10 SDK](https://dotnet.microsoft.com/download) and [Node.js](https://nodejs.org). The frontend is served over HTTPS using the ASP.NET Core development certificate (`dotnet dev-certs https --trust` to trust it).

Run the startup script from the repository root. It works the same on Windows, macOS, Linux and WSL2, and needs nothing beyond Node.js (no `npm install` at the root). It starts the API on `https://localhost:40443` and the frontend on `https://localhost:4200`; the frontend proxies `/api` calls to the API and waits for it to be up before serving.

```bash
node scripts/dev.js                  # both services, generated data (Ctrl+C stops both)
node scripts/dev.js --tab            # each service in its own tab
node scripts/dev.js --real           # real MoveBank data (needs secrets)
node scripts/dev.js --help           # all options
```

npm shortcuts: `npm run dev`, `dev:real`, `dev:tab`, `dev:real:tab`, `dev:window` and `dev:real:window`. Other combinations can be passed after `--` (`npm run dev -- --no-watch`), except in PowerShell, which can drop the `--`; use `node scripts/dev.js ...` there.

| Option | Effect |
|---|---|
| `--real` | Use real MoveBank data (needs MoveBank, AWS and SQL Server secrets). The default is generated data, which needs none |
| `--tab` | Run each service in its own new tab |
| `--window` | Run each service in its own new window |
| `--backend-only` | Start only the API |
| `--frontend-only` | Start only the frontend |
| `--no-watch` | Run the API without `dotnet watch` (no hot reload) |

`--tab` works in Windows Terminal (including from WSL2), iTerm2 and Ghostty. Terminal.app can't open tabs from a script reliably, so it gets separate windows instead, and Windows without Windows Terminal gets separate console windows. With `--real`, the API needs real MoveBank, AWS and database configuration.

On macOS/Linux, `./start-dev.sh` takes the same options and works the same way.

## Checks

```bash
cd WildlifeTracker && npx ng lint && npx ng build && npx ng test --watch=false
dotnet test
```

## Project Roadmap

Future development will focus on expanding the application's feature set and improving the user experience.

* Implement user accounts to allow for saved settings and studies.
* Develop advanced search and filtering capabilities (e.g., by date, author, species).
* Integrate the deck.gl Trips Layer to animate animal movements over time.
* Enhance the control panel to provide more data visualization options.
* Refine the overall UI and UX.

## Acknowledgements

* **Data Source:** Wikelski M, Davidson SC, Kays R. [year]. Movebank: archive, analysis, and sharing of animal movement data. Hosted by the Max Planck Institute of Animal Behavior. www.movebank.org
* **Research Paper:** Kays R, Davidson SC, Berger M, Bohrer G, et al. 2022. The Movebank system for studying global animal movement and demography. Methods Ecol Evol. https://doi.org/10.1111/2041-210X.13767
