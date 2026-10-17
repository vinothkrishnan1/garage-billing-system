#!/bin/bash

# ============================================
# Garage Billing System - Startup Script
# ============================================
# Run this from the project root:
#   bash start.sh
# ============================================

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"
BACKEND_DIR="$ROOT_DIR/backend"
FRONTEND_DIR="$ROOT_DIR/frontend"

echo ""
echo "============================================"
echo "  Garage Billing System - Starting..."
echo "============================================"

# Kill any existing servers
echo "[1/3] Stopping any old running servers..."
pkill -f "tsx watch src/server.ts" 2>/dev/null
pkill -f "vite" 2>/dev/null
sleep 1

# Start Backend
echo "[2/3] Starting Backend (http://localhost:5000)..."
cd "$BACKEND_DIR"
npm run dev &
BACKEND_PID=$!
sleep 4

# Start Frontend
echo "[3/3] Starting Frontend (http://localhost:3000)..."
cd "$FRONTEND_DIR"
npm run dev &
FRONTEND_PID=$!
sleep 3

echo ""
echo "============================================"
echo "  ✅ Both servers are running!"
echo ""
echo "  🌐 Open in browser: http://localhost:3000"
echo "  🔑 Username: adminer"
echo "  🔑 Password: Sh@nV!"
echo ""
echo "  Press Ctrl+C to stop all servers."
echo "============================================"
echo ""

# Wait for both processes
wait $BACKEND_PID $FRONTEND_PID
