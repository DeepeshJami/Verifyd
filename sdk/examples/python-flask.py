"""
Verifyd Python Backend Integration Example

This example shows how to integrate Verifyd into your Python backend using Flask.
"""

import os
import json
import hmac
import hashlib
import requests
from flask import Flask, request, jsonify
from datetime import datetime

app = Flask(__name__)

class VerifydSDK:
    def __init__(self, api_key, api_url="https://api.verifyd.com", webhook_secret=""):
        if not api_key or not api_key.startswith("vfy_"):
            raise ValueError("Invalid API key format. API key should start with 'vfy_'")
        
        self.api_key = api_key
        self.api_url = api_url
        self.webhook_secret = webhook_secret
    
    def _request(self, endpoint, method="GET", data=None):
        """Make HTTP request to Verifyd API"""
        url = f"{self.api_url}{endpoint}"
        headers = {
            "Content-Type": "application/json",
            "X-API-Key": self.api_key
        }
        
        response = requests.request(
            method=method,
            url=url,
            headers=headers,
            json=data if data else None
        )
        
        if not response.ok:
            error_data = response.json() if response.content else {"error": "Unknown error"}
            raise Exception(f"API request failed: {error_data.get('error', response.reason)}")
        
        return response.json()
    
    def initiate_consent(self, identity_id, scopes, redirect_uri=None, state=None):
        """Initiate consent flow for an identity"""
        data = {
            "identityId": identity_id,
            "scopes": scopes
        }
        
        if redirect_uri:
            data["redirectUri"] = redirect_uri
        if state:
            data["state"] = state
            
        return self._request("/api/v1/consent/initiate", "POST", data)
    
    def get_identity(self, identity_id):
        """Get identity data (requires consent)"""
        return self._request(f"/api/v1/partner/identities/{identity_id}")
    
    def get_partner_info(self):
        """Get partner information"""
        return self._request("/api/v1/partner/info")
    
    def verify_webhook(self, payload, headers):
        """Verify webhook signature"""
        try:
            signature = headers.get("x-vfy-signature")
            timestamp = headers.get("x-vfy-timestamp")
            
            if not signature or not timestamp:
                return {"valid": False}
            
            # Extract API key prefix for per-partner secret derivation
            api_key_prefix = self.api_key.split("_")[1][:8]
            per_partner_secret = self.webhook_secret + api_key_prefix
            
            # Compute expected signature
            message = f"{timestamp}.{payload}"
            expected_signature = hmac.new(
                per_partner_secret.encode("utf-8"),
                message.encode("utf-8"),
                hashlib.sha256
            ).hexdigest()
            
            # Timing-safe comparison
            is_valid = hmac.compare_digest(signature, expected_signature)
            
            if is_valid:
                return {
                    "valid": True,
                    "payload": json.loads(payload)
                }
            
            return {"valid": False}
            
        except Exception:
            return {"valid": False}

# Initialize Verifyd SDK
verifyd = VerifydSDK(
    api_key=os.getenv("VERIFYD_API_KEY"),
    api_url=os.getenv("VERIFYD_API_URL", "https://api.verifyd.com"),
    webhook_secret=os.getenv("VERIFYD_WEBHOOK_SECRET", "")
)

@app.route("/api/verifyd/initiate-consent", methods=["POST"])
def initiate_consent():
    """Step 1: Initiate consent flow"""
    try:
        data = request.get_json()
        identity_id = data.get("identityId")
        scopes = data.get("scopes")
        redirect_uri = data.get("redirectUri")
        state = data.get("state")
        
        if not identity_id or not scopes:
            return jsonify({"error": "identityId and scopes are required"}), 400
        
        consent = verifyd.initiate_consent(
            identity_id=identity_id,
            scopes=scopes,
            redirect_uri=redirect_uri,
            state=state
        )
        
        return jsonify(consent)
        
    except Exception as e:
        print(f"Consent initiation failed: {e}")
        return jsonify({
            "error": "Failed to initiate consent",
            "message": str(e)
        }), 500

@app.route("/webhooks/verifyd", methods=["POST"])
def verifyd_webhook():
    """Step 2: Handle webhook notifications"""
    try:
        payload = request.get_data(as_text=True)
        headers = dict(request.headers)
        
        # Verify webhook signature
        verification = verifyd.verify_webhook(payload, headers)
        
        if not verification["valid"]:
            print("Invalid webhook signature received")
            return jsonify({"error": "Invalid signature"}), 401
        
        webhook_data = verification["payload"]
        event_type = headers.get("x-vfy-event-type")
        
        print(f"Received {event_type} for identity {webhook_data['identityId']}")
        
        # Process the webhook based on event type
        if event_type == "identity.updated":
            handle_identity_update(webhook_data)
        elif event_type == "address.changed":
            handle_address_change(webhook_data)
        elif event_type == "verification.completed":
            handle_verification_completed(webhook_data)
        else:
            print(f"Unknown event type: {event_type}")
        
        return jsonify({"received": True})
        
    except Exception as e:
        print(f"Webhook processing failed: {e}")
        return jsonify({"error": "Webhook processing failed"}), 500

@app.route("/api/users/<user_id>/verifyd-identity", methods=["GET"])
def get_user_verifyd_identity(user_id):
    """Step 3: Pull identity data when needed"""
    try:
        # Map your internal user ID to Verifyd identity ID
        identity_id = get_verifyd_identity_id(user_id)
        
        if not identity_id:
            return jsonify({
                "error": "No Verifyd identity found for this user"
            }), 404
        
        identity = verifyd.get_identity(identity_id)
        
        return jsonify(identity)
        
    except Exception as e:
        print(f"Failed to get identity: {e}")
        
        if "Access denied" in str(e):
            return jsonify({
                "error": "No consent for this identity"
            }), 403
        
        return jsonify({
            "error": "Failed to get identity data",
            "message": str(e)
        }), 500

@app.route("/api/verifyd/partner-info", methods=["GET"])
def get_partner_info():
    """Get partner information"""
    try:
        partner_info = verifyd.get_partner_info()
        return jsonify(partner_info)
    except Exception as e:
        print(f"Failed to get partner info: {e}")
        return jsonify({
            "error": "Failed to get partner information",
            "message": str(e)
        }), 500

# Webhook event handlers
def handle_identity_update(data):
    """Handle identity update event"""
    print("Identity updated:", {
        "identityId": data["identityId"],
        "newVersion": data["data"]["newVersion"],
        "changes": data["data"]["changes"]
    })
    
    # TODO: Update your local database with the new information

def handle_address_change(data):
    """Handle address change event"""
    print("Address changed:", {
        "identityId": data["identityId"],
        "newAddress": data["data"]["newAddress"]
    })
    
    # TODO: Update shipping addresses, billing info, etc.

def handle_verification_completed(data):
    """Handle verification completed event"""
    print("Verification completed:", {
        "identityId": data["identityId"],
        "verificationType": data["data"]["type"],
        "status": data["data"]["status"]
    })
    
    # TODO: Update user verification status in your system

def get_verifyd_identity_id(user_id):
    """Map your user ID to Verifyd identity ID"""
    # TODO: Implement your mapping logic
    # This should query your database to find the Verifyd identity ID
    # associated with your internal user ID
    return None

@app.errorhandler(Exception)
def handle_error(error):
    """Handle unhandled errors"""
    print(f"Unhandled error: {error}")
    return jsonify({
        "error": "Internal server error",
        "message": str(error) if app.debug else None
    }), 500

if __name__ == "__main__":
    port = int(os.getenv("PORT", 3000))
    print(f"Server running on port {port}")
    print(f"Verifyd webhook endpoint: http://localhost:{port}/webhooks/verifyd")
    app.run(host="0.0.0.0", port=port, debug=True)
