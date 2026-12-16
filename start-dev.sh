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

# Function to start backend
start_backend() {
    print_color "🚀 Starting WildlifeTrackerAPI (.NET 10)..." "$CYAN"
    cd WildlifeTrackerAPI
    
    local profile="WildlifeTrackerAPI"
    if [ "$DUMMY" = true ]; then
        profile="DummyData"
        print_color "🧪 Using generated dummy data" "$YELLOW"
    fi

    # Start backend in background
    if [ "$1" = "no-watch" ]; then
        print_color "▶️  Running: dotnet run --launch-profile $profile" "$CYAN"
        dotnet run --launch-profile "$profile" &
    else
        print_color "▶️  Running: dotnet watch run --launch-profile $profile (with file watching)" "$CYAN"
        dotnet watch run --launch-profile "$profile" &
    fi
    
    BACKEND_PID=$!
    cd ..
    print_color "✅ Backend started on https://localhost:40443 and http://localhost:40080" "$GREEN"
    sleep 2  # Give backend time to start
}

# Function to start frontend
start_frontend() {
    print_color "🌐 Starting WildlifeTracker (Angular 21)..." "$CYAN"
    cd WildlifeTracker
    
    # Check if node_modules exists
    if [ ! -d "node_modules" ]; then
        print_color "📦 Installing npm dependencies..." "$YELLOW"
        npm install
    fi
    
    print_color "▶️  Running: npm start (with SSL certificates)" "$CYAN"
    npm start &
    FRONTEND_PID=$!
    cd ..
    print_color "✅ Frontend will start on https://localhost:4200 (may take a moment to compile)" "$GREEN"
}

# Function to cleanup on exit
cleanup() {
    trap - SIGINT SIGTERM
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
trap cleanup SIGINT SIGTERM

# Parse command line arguments
BACKEND_ONLY=false
FRONTEND_ONLY=false
NO_WATCH=false
DUMMY=false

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
        --help)
            print_color "Usage: ./start-dev.sh [OPTIONS]" "$CYAN"
            print_color "Options:" "$CYAN"
            print_color "  --backend-only   Start only the backend API" "$CYAN"
            print_color "  --frontend-only  Start only the frontend app" "$CYAN"
            print_color "  --no-watch       Start backend without file watching" "$CYAN"
            print_color "  --dummy          Use generated data (no MoveBank, AWS, database or secrets)" "$CYAN"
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

# Start services based on options
if [ "$BACKEND_ONLY" = true ]; then
    if [ "$NO_WATCH" = true ]; then
        start_backend "no-watch"
    else
        start_backend
    fi
elif [ "$FRONTEND_ONLY" = true ]; then
    start_frontend
else
    # Start both services
    if [ "$NO_WATCH" = true ]; then
        start_backend "no-watch"
    else
        start_backend
    fi
    start_frontend
    
    print_color "" 
    print_color "🎉 Both services are starting!" "$GREEN"
    print_color "📡 API: https://localhost:40443 (Swagger: https://localhost:40443/swagger)" "$CYAN"
    print_color "🌐 Frontend: https://localhost:4200" "$CYAN"
    print_color "" 
    print_color "💡 The Angular app will automatically proxy API calls to the backend." "$CYAN"
    print_color "⏹️  Press Ctrl+C to stop all services." "$YELLOW"
fi

print_color ""
print_color "✨ Development environment ready!" "$GREEN"
print_color "Press Ctrl+C to stop all services..." "$YELLOW"

# Wait for processes to finish or for interrupt
wait
