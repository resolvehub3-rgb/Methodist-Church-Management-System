# Biometric Fingerprint Hardware Bridge Specification

Nazareth supports any dedicated fingerprint attendance terminal via a clean, vendor-neutral HTTP push / local bridge integration. **No raw fingerprint images or biometric templates are stored in the database or exposed to the browser.** All template capture and 1:N matching run on the physical terminal.

## Authentication Headers (Required for Device Routes)

Every physical terminal or local bridge connector (for example, a Python/Node service talking to a ZKTeco, Suprema, Hikvision, or DigitalPersona SDK) sends these two headers:

- `X-Device-Serial`: Registered terminal serial number
- `X-Device-Key`: Plaintext API key returned **once** when registering the device in **Attendance → Biometric Devices** (stored strictly as a SHA-256 hash on the server)

## Supported Endpoints

### 1. Device Heartbeat (marks terminal Online)
```http
POST /api/biometric/devices/heartbeat
X-Device-Serial: <SERIAL>
X-Device-Key: <API_KEY>
Content-Type: application/json

{ "status": "Online" }
```

### 2. Confirm Member Fingerprint Enrollment
Triggered after the physical terminal finishes scanning the member's finger for a `Pending` enrollment request:
```http
POST /api/biometric/enrollments/confirm
X-Device-Serial: <SERIAL>
X-Device-Key: <API_KEY>
Content-Type: application/json

{
  "memberId": "<MEMBER_UUID>",
  "deviceUserId": "<DEVICE_USER_ID>",
  "status": "Enrolled",
  "error": ""
}
```
Use `"status": "Failed"` with an `"error"` message if the terminal capture fails.

### 3. Real-Time Entrance Check-In
```http
POST /api/biometric/checkin
X-Device-Serial: <SERIAL>
X-Device-Key: <API_KEY>
Content-Type: application/json

{
  "deviceEventId": "<UNIQUE_TERMINAL_EVENT_ID>",
  "deviceUserId": "<DEVICE_USER_ID>",
  "eventTimestamp": "2026-12-27T08:30:00.000Z"
}
```
Responses:
- `201 { "status": "Recorded", "member": ..., "session": ..., "checkedInAt": ... }`
- `200 { "status": "Duplicate", "message": "ALREADY CHECKED IN", "originalCheckedInAt": ... }`
- `409 / 404 { "status": "Rejected", "reason": ... }`

### 4. Offline Event Queue Sync
```http
POST /api/biometric/sync-offline
X-Device-Serial: <SERIAL>
X-Device-Key: <API_KEY>
Content-Type: application/json

{
  "syncBatchId": "<BATCH_ID>",
  "events": [
    {
      "deviceEventId": "<UNIQUE_EVENT_ID>",
      "deviceUserId": "<DEVICE_USER_ID>",
      "eventTimestamp": "2026-12-27T08:30:00.000Z"
    }
  ]
}
```
Events are sorted chronologically, deduplicated by `deviceEventId` and `(member_id, service_session_id)`, and original timestamps are preserved.

## Supported Hardware Models (via Local Connector)
- **ZKTeco** (ADMS Push or `pyzk` local bridge)
- **Suprema** (BioStar 2 webhook bridge)
- **Hikvision** (ISAPI Access Control event listener)
- **DigitalPersona / HID** (local SDK bridge calling the endpoints above)
