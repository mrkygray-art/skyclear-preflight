# Incoming missions (local rehearsal)
Serve the repository on localhost and open dev/incoming-missions.html. The displayed demo code refers only to an in-memory fictional broker. The inbox uses a dedicated IndexedDB demo database; no operational flight or authorization is written. Do not use real customer data.

The reusable receiver and incoming-mission UI accept a host-supplied explicitly trusted HTTPS broker and transactional pending inbox. There is no real endpoint, credential, dispatch integration or production navigation wiring in this candidate. Pilot review, flight creation, scheduling and authorization remain separate. A receipt is only acknowledgment of pending staging.
