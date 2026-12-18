#!/bin/bash

# =============================================================================
# Wildlife Tracker Development Startup Script (Unix/Linux/macOS)
# =============================================================================
# Starts both the WildlifeTracker frontend and WildlifeTrackerAPI backend
# - WildlifeTrackerAPI (.NET 10) on https://localhost:40443 and http://localhost:40080  
# - WildlifeTracker (Angular 21) on https://localhost:4200 with SSL certificates
# --dummy serves generated data: no MoveBank, AWS, SQL Server or secrets needed
# =============================================================================

set -e  # Exit on any error
set -m  # Job control: each background service gets its own process group

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
NC='\033[0m' # No Color

print_color() {
    printf "${2}${1}${NC}\n"
}

check_command() {
    if ! command -v "$1" &> /dev/null; then
        print_color "❌ Error: $1 not found. Please install $2." "$RED"
        exit 1
    fi
}

# Check if we're in the right directory
if [ ! -f "WildlifeTrackerProject.sln" ]; then
    print_color "❌ Error: WildlifeTrackerProject.sln not found. Please run this script from the project root directory." "$RED"
    exit 1
fi

print_color "🎯 Wildlife Tracker Development Startup Script" "$CYAN"
print_color "===============================================" "$CYAN"

# Check prerequisites
check_command "dotnet" ".NET 10 SDK"
check_command "npm" "Node.js"

# Check if projects exist
if [ ! -f "WildlifeTrackerAPI/WildlifeTrackerAPI.csproj" ]; then
    print_color "❌ Error: WildlifeTrackerAPI.csproj not found." "$RED"
    exit 1
fi

if [ ! -f "WildlifeTracker/package.json" ]; then
    print_color "❌ Error: package.json not found in WildlifeTracker directory." "$RED"
    exit 1
fi

# =============================================================================
# Separate tabs/windows (--tab / --window)
# =============================================================================
# Supported: iTerm2, Ghostty (tabs + windows), Terminal.app (windows only:
# its tabs can only be scripted by faking keypresses), and Windows Terminal
# from WSL2 (tabs + windows). Anything else falls back to this terminal.

PROJECT_ROOT="$(pwd)"

# Single-quote a string for bash/zsh: it's typed into the new tab's shell
shell_quote() {
    printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"
}

# Prints the terminal we can script, or nothing if unsupported
detect_terminal() {
    if [ -n "$WSL_DISTRO_NAME" ] && command -v wt.exe &> /dev/null; then
        echo "windows-terminal"
    elif [ "$(uname -s)" = "Darwin" ]; then
        case "$TERM_PROGRAM" in
            iTerm.app) echo "iterm2" ;;
            ghostty)   echo "ghostty" ;;
            # Terminal.app, or an unscriptable host (VS Code, tmux...):
            # Terminal.app windows work from anywhere on macOS
            *)         echo "terminal-app" ;;
        esac
    fi
}

# open_in_terminal <title> <directory> <command>
open_in_terminal() {
    local title="$1" dir="$2" cmd="$3"
    case "$TERMINAL_APP" in
        iterm2)
            osascript - "$LAUNCH_MODE" "$title" "cd $(shell_quote "$dir") && $cmd" > /dev/null <<'EOF'
on run argv
    set {theMode, theTitle, theCmd} to argv
    tell application id "com.googlecode.iterm2"
        if theMode is "tab" and (count of windows) > 0 then
            tell current window to set newTab to (create tab with default profile)
            set theSession to current session of newTab
        else
            set newWindow to (create window with default profile)
            set theSession to current session of newWindow
        end if
        tell theSession
            set name to theTitle
            write text theCmd
        end tell
    end tell
end run
EOF
            ;;
        ghostty)
            osascript - "$LAUNCH_MODE" "$title" "$dir" "$cmd" > /dev/null <<'EOF'
on run argv
    set {theMode, theTitle, theDir, theCmd} to argv
    tell application id "com.mitchellh.ghostty"
        set cfg to new surface configuration
        set initial working directory of cfg to theDir
        set initial input of cfg to theCmd & linefeed
        if theMode is "tab" and (count of windows) > 0 then
            set newTab to new tab in front window with configuration cfg
        else
            set newWindow to new window with configuration cfg
            set newTab to selected tab of newWindow
        end if
        try
            set name override of newTab to theTitle
        end try
    end tell
end run
EOF
            ;;
        terminal-app)
            osascript - "$title" "cd $(shell_quote "$dir") && $cmd" > /dev/null <<'EOF'
on run argv
    set {theTitle, theCmd} to argv
    tell application id "com.apple.Terminal"
        activate
        set newTab to do script theCmd
        try
            set custom title of newTab to theTitle
        end try
    end tell
end run
EOF
            ;;
        windows-terminal)
            # -w 0 = the most recent Windows Terminal window, -w new = a new one.
            # No ';' in the command: wt treats it as a separator. The shell is
            # interactive (-i) so nvm/.bashrc PATH setup applies, and stays open
            # after the service exits, like the other terminals.
            local target="0"
            [ "$LAUNCH_MODE" = "window" ] && target="new"
            local user_shell="${SHELL:-bash}"
            wt.exe -w "$target" new-tab --title "$title" \
                wsl.exe -d "$WSL_DISTRO_NAME" --cd "$dir" -- \
                "$user_shell" -lic "$cmd || true && exec $user_shell -l"
            ;;
    esac
}

# Start a service in the background here, or in its own tab/window
# run_service <title> <directory> <command...>
run_service() {
    local title="$1" dir="$2"
    shift 2
    if [ "$LAUNCH_MODE" = "inline" ]; then
        cd "$dir"
        # Not the keyboard: with job control on (set -m), a background job that uses it gets suspended.
        "$@" < /dev/null &
        LAST_PID=$!
        cd "$PROJECT_ROOT"
    elif ! open_in_terminal "$title" "$PROJECT_ROOT/$dir" "$*"; then
        print_color "❌ Error: couldn't open a new $LAUNCH_MODE for $title." "$RED"
        if [ "$TERMINAL_APP" != "windows-terminal" ]; then
            print_color "   macOS may have blocked it: allow your terminal under System Settings › Privacy & Security › Automation, or run without --$LAUNCH_MODE." "$YELLOW"
        fi
        exit 1
    fi
}

# Stop early, and say what holds the port, if an old API is still running
# (a closed terminal or tab can leave `dotnet watch` and the API behind).
check_backend_ports() {
    command -v lsof &> /dev/null || return 0
    local port holder
    for port in 40080 40443; do
        holder="$(lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null | head -n 1)"
        if [ -n "$holder" ]; then
            print_color "❌ Error: port $port is already in use by process $holder ($(ps -p "$holder" -o comm= 2>/dev/null))." "$RED"
            print_color "   A previous run is probably still alive. Stop it with: kill $holder" "$YELLOW"
            print_color "   (If it was started by 'dotnet watch', also check: pgrep -fl 'dotnet watch')" "$YELLOW"
            exit 1
        fi
    done
}

# Function to start backend
start_backend() {
    check_backend_ports
    print_color "🚀 Starting WildlifeTrackerAPI (.NET 10)..." "$CYAN"

    local profile="WildlifeTrackerAPI"
    if [ "$DUMMY" = true ]; then
        profile="DummyData"
        print_color "🧪 Using generated dummy data" "$YELLOW"
    fi

    local cmd=(dotnet watch run --launch-profile "$profile")
    if [ "$NO_WATCH" = true ]; then
        cmd=(dotnet run --launch-profile "$profile")
    fi

    print_color "▶️  Running: ${cmd[*]}" "$CYAN"
    run_service "API" "WildlifeTrackerAPI" "${cmd[@]}"
    BACKEND_PID=$LAST_PID
    print_color "✅ Backend starting on https://localhost:40443 and http://localhost:40080" "$GREEN"
}

# Function to start frontend
start_frontend() {
    print_color "🌐 Starting WildlifeTracker (Angular 21)..." "$CYAN"

    # Install here, before any new tab opens, so a first run can't race it
    if [ ! -d "WildlifeTracker/node_modules" ]; then
        print_color "📦 Installing npm dependencies..." "$YELLOW"
        (cd WildlifeTracker && npm install)
    fi

    local cmd=(npm start)
    if [ "$FRONTEND_ONLY" = true ]; then
        cmd=(npm start -- --no-api-wait)
    fi

    print_color "▶️  Running: ${cmd[*]} (with SSL certificates; waits for the API before serving)" "$CYAN"
    run_service "Frontend" "WildlifeTracker" "${cmd[@]}"
    FRONTEND_PID=$LAST_PID
    print_color "✅ Frontend will start on https://localhost:4200 (may take a moment to compile)" "$GREEN"
}

# Function to cleanup on exit
cleanup() {
    trap - SIGINT SIGTERM SIGHUP
    print_color "\n🛑 Shutting down services..." "$YELLOW"
    # Kill each service's whole process group (negative PID) so child
    # processes like the built API and `ng serve` don't outlive the script.
    # SIGINT first (what Ctrl+C sends; `dotnet watch` ignores SIGTERM while
    # idle), then SIGKILL anything still alive after a grace period.
    local pids="$BACKEND_PID $FRONTEND_PID"
    for pid in $pids; do
        kill -INT -- "-$pid" 2>/dev/null || kill -INT "$pid" 2>/dev/null || true
    done
    for _ in 1 2 3 4 5 6 7 8 9 10; do
        local alive=false
        for pid in $pids; do
            if kill -0 -- "-$pid" 2>/dev/null; then alive=true; fi
        done
        [ "$alive" = false ] && break
        sleep 1
    done
    for pid in $pids; do
        kill -KILL -- "-$pid" 2>/dev/null || true
    done
    wait 2>/dev/null || true
    print_color "✅ Services stopped." "$GREEN"
    exit 0
}

# Set up signal handlers
# SIGHUP is what closing the terminal sends: stop the services then too
trap cleanup SIGINT SIGTERM SIGHUP

# Parse command line arguments
BACKEND_ONLY=false
FRONTEND_ONLY=false
NO_WATCH=false
DUMMY=false
LAUNCH_MODE=inline

for arg in "$@"; do
    case $arg in
        --backend-only)
            BACKEND_ONLY=true
            shift
            ;;
        --frontend-only)
            FRONTEND_ONLY=true
            shift
            ;;
        --no-watch)
            NO_WATCH=true
            shift
            ;;
        --dummy)
            DUMMY=true
            shift
            ;;
        --tab|--window)
            if [ "$LAUNCH_MODE" != inline ]; then
                print_color "❌ Error: use only one of --tab and --window." "$RED"
                exit 1
            fi
            LAUNCH_MODE="${arg#--}"
            shift
            ;;
        --help)
            print_color "Usage: ./start-dev.sh [OPTIONS]" "$CYAN"
            print_color "Options:" "$CYAN"
            print_color "  --backend-only   Start only the backend API" "$CYAN"
            print_color "  --frontend-only  Start only the frontend app" "$CYAN"
            print_color "  --no-watch       Start backend without file watching" "$CYAN"
            print_color "  --dummy          Use generated data (no MoveBank, AWS, database or secrets)" "$CYAN"
            print_color "  --tab            Run each service in its own new tab (iTerm2, Ghostty, Windows Terminal via WSL)" "$CYAN"
            print_color "  --window         Run each service in its own new window (also Terminal.app)" "$CYAN"
            print_color "  --help           Show this help message" "$CYAN"
            exit 0
            ;;
        *)
            print_color "Unknown option: $arg. Use --help for usage information." "$RED"
            exit 1
            ;;
    esac
done

if [ "$DUMMY" = true ] && [ "$FRONTEND_ONLY" = true ]; then
    print_color "❌ Error: --dummy configures the backend, so it can't be combined with --frontend-only." "$RED"
    exit 1
fi

if [ "$LAUNCH_MODE" != inline ]; then
    TERMINAL_APP="$(detect_terminal)"
    if [ -z "$TERMINAL_APP" ]; then
        print_color "⚠️  --$LAUNCH_MODE isn't supported in this terminal; running everything here instead." "$YELLOW"
        LAUNCH_MODE=inline
    elif [ "$LAUNCH_MODE" = tab ] && [ "$TERMINAL_APP" = terminal-app ]; then
        print_color "⚠️  Terminal.app tabs can't be opened reliably from a script; using new windows instead." "$YELLOW"
        LAUNCH_MODE=window
    fi
fi

# Start services based on options
if [ "$BACKEND_ONLY" = true ]; then
    start_backend
elif [ "$FRONTEND_ONLY" = true ]; then
    start_frontend
else
    # Start both services
    start_backend
    start_frontend
    
    print_color "" 
    print_color "🎉 Both services are starting!" "$GREEN"
    print_color "📡 API: https://localhost:40443 (Swagger: https://localhost:40443/swagger)" "$CYAN"
    print_color "🌐 Frontend: https://localhost:4200" "$CYAN"
    print_color "" 
    print_color "💡 The Angular app will automatically proxy API calls to the backend." "$CYAN"
fi

if [ "$LAUNCH_MODE" != inline ]; then
    print_color ""
    print_color "✨ Services are running in their own ${LAUNCH_MODE}s." "$GREEN"
    print_color "⏹️  Press Ctrl+C in a $LAUNCH_MODE to stop that service." "$YELLOW"
    exit 0
fi

print_color ""
print_color "✨ Development environment ready!" "$GREEN"
print_color "Press Ctrl+C to stop all services..." "$YELLOW"

# Wait for processes to finish or for interrupt
wait
