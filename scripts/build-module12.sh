#!/bin/bash

# Module 12 Build and Test Script
# Builds the SDK and runs comprehensive tests

set -e

echo "🔨 Building Module 12: SDK & Partner Developer Experience..."

# Build the SDK
echo "📦 Building SDK..."
cd sdk
npx tsc --outDir dist --declaration --target es2020 --module commonjs src/index.ts
echo "✅ SDK built successfully"

# Verify build artifacts
if [ ! -f "dist/index.js" ] || [ ! -f "dist/index.d.ts" ]; then
    echo "❌ Build artifacts not found"
    exit 1
fi

echo "✅ Build artifacts verified"

# Run enhanced tests
cd ..
echo "🧪 Running enhanced test suite..."
npx ts-node api/src/test-module12-enhanced.ts

echo ""
echo "🎉 Module 12 build and test completed successfully!"
echo ""
echo "📋 Build outputs:"
echo "   • sdk/dist/index.js - Compiled SDK"
echo "   • sdk/dist/index.d.ts - TypeScript definitions"
echo ""
echo "🚀 SDK is ready for integration!"
