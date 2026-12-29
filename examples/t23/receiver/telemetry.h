/* SWORT T23 bench receiver. C99, fixed storage, caller-owned state. */
#ifndef SWORT_T23_TELEMETRY_H
#define SWORT_T23_TELEMETRY_H
#include <stddef.h>
#include <stdint.h>

typedef struct {
    uint8_t frame[9], used, valid, sequence;
    int16_t temp_centi_c;
    uint16_t bus_mv;
    uint32_t last_byte_ms, accepted_ms, good, errors, dropped, timeouts;
} xr_receiver;

void xr_init(xr_receiver *rx);
void xr_feed(xr_receiver *rx, const uint8_t *bytes, size_t count, uint32_t ms);
/* Call while idle as well. Advances partial-frame timeout processing. */
const char *xr_health(xr_receiver *rx, uint32_t ms);
#endif
