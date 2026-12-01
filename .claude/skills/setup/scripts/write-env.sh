#!/bin/bash
# Write .env file with provided values
# Usage: write-env.sh <domain> <api_token> [widget_origin]
#        write-env.sh <domain> --client-credentials <client_id> <client_secret> [widget_origin]
#
# A tenant issues its API token in one of two shapes. The first form writes a
# legacy token; the second writes the client ID and secret a newly provisioned
# tenant issues, which the widget exchanges for a bearer token. Only one shape
# is written: setting both is a configuration error.
#
# widget_origin defaults to http://localhost:3000 (local development)
# REQUIRE_IMPERSONATION=true is always written: the widget then refuses to call
# AMPECO when its "Enable admin user impersonation" setting is off
# Outputs: result=created or result=updated, and shape=legacy or shape=client_credentials

usage() {
    echo "usage: write-env.sh <domain> <api_token> [widget_origin]"
    echo "       write-env.sh <domain> --client-credentials <client_id> <client_secret> [widget_origin]"
}

DOMAIN="$1"

if [ -z "$DOMAIN" ]; then
    echo "error=missing_arguments"
    usage
    exit 1
fi

if [ "$2" = "--client-credentials" ]; then
    SHAPE="client_credentials"
    CLIENT_ID="$3"
    CLIENT_SECRET="$4"
    WIDGET_ORIGIN="${5:-http://localhost:3000}"
    if [ -z "$CLIENT_ID" ] || [ -z "$CLIENT_SECRET" ]; then
        echo "error=missing_arguments"
        usage
        exit 1
    fi
    CREDENTIAL_LINES="AMPECO_CLIENT_ID=${CLIENT_ID}
AMPECO_CLIENT_SECRET=${CLIENT_SECRET}"
else
    SHAPE="legacy"
    API_TOKEN="$2"
    WIDGET_ORIGIN="${3:-http://localhost:3000}"
    if [ -z "$API_TOKEN" ]; then
        echo "error=missing_arguments"
        usage
        exit 1
    fi
    CREDENTIAL_LINES="AMPECO_API_TOKEN=${API_TOKEN}"
fi

if [ -f ".env" ]; then
    ACTION="updated"
else
    ACTION="created"
fi

cat > .env <<EOF
AMPECO_BASE_DOMAIN=${DOMAIN}
${CREDENTIAL_LINES}
WIDGET_ORIGIN=${WIDGET_ORIGIN}
REQUIRE_IMPERSONATION=true
NODE_ENV=development
EOF

echo "result=${ACTION}"
echo "shape=${SHAPE}"
