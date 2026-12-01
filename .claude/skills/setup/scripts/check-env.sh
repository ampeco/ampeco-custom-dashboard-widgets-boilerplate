#!/bin/bash
# Phase 0: Environment Detection
# Outputs structured key=value pairs for the setup wizard to parse

# Node.js
NODE_VERSION=$(node --version 2>/dev/null || echo "not_found")
echo "node_version=$NODE_VERSION"

# npm
NPM_VERSION=$(npm --version 2>/dev/null || echo "not_found")
echo "npm_version=$NPM_VERSION"

# .env file
if [ -f ".env" ]; then
    echo "env_file=exists"
    if grep -q "^AMPECO_BASE_DOMAIN=" .env 2>/dev/null; then
        echo "env_AMPECO_BASE_DOMAIN=set"
    else
        echo "env_AMPECO_BASE_DOMAIN=not_set"
    fi
    # A tenant issues its API token either as a single legacy value or as a
    # client ID and a secret. Exactly one of the two shapes belongs in .env.
    HAS_API_TOKEN=no
    HAS_CLIENT_ID=no
    HAS_CLIENT_SECRET=no
    grep -q "^AMPECO_API_TOKEN=." .env 2>/dev/null && HAS_API_TOKEN=yes
    grep -q "^AMPECO_CLIENT_ID=." .env 2>/dev/null && HAS_CLIENT_ID=yes
    grep -q "^AMPECO_CLIENT_SECRET=." .env 2>/dev/null && HAS_CLIENT_SECRET=yes

    if [ "$HAS_API_TOKEN" = "yes" ] && { [ "$HAS_CLIENT_ID" = "yes" ] || [ "$HAS_CLIENT_SECRET" = "yes" ]; }; then
        echo "env_credential=both_shapes"
    elif [ "$HAS_CLIENT_ID" = "yes" ] && [ "$HAS_CLIENT_SECRET" = "yes" ]; then
        echo "env_credential=client_credentials"
    elif [ "$HAS_CLIENT_ID" = "yes" ] || [ "$HAS_CLIENT_SECRET" = "yes" ]; then
        echo "env_credential=incomplete_pair"
    elif [ "$HAS_API_TOKEN" = "yes" ]; then
        echo "env_credential=legacy"
    else
        echo "env_credential=not_set"
    fi
    if grep -q "^WIDGET_ORIGIN=." .env 2>/dev/null; then
        echo "env_WIDGET_ORIGIN=set"
    else
        echo "env_WIDGET_ORIGIN=not_set"
    fi
    if grep -qi "^REQUIRE_IMPERSONATION=true" .env 2>/dev/null; then
        echo "env_REQUIRE_IMPERSONATION=set"
    else
        echo "env_REQUIRE_IMPERSONATION=not_set"
    fi
else
    echo "env_file=not_found"
fi

# node_modules
if [ -d "node_modules" ]; then
    echo "node_modules=exists"
    if [ -f "node_modules/@ampeco/ampeco-ui/package.json" ]; then
        echo "ampeco_ui=installed"
    else
        echo "ampeco_ui=not_found"
    fi
else
    echo "node_modules=not_found"
    echo "ampeco_ui=not_found"
fi
