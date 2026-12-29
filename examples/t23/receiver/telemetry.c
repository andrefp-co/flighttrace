#include "telemetry.h"
#include <string.h>

void xr_init(xr_receiver *r) {
    memset(r, 0, sizeof *r);
}

static void poll(xr_receiver *r, uint32_t ms) {
    if (r->used && ms - r->last_byte_ms >= 120u) {
        r->used = 0;
        r->timeouts++;
    }
    /* A stale sample stays stale even when the 32-bit time counter wraps. */
    if (r->valid == 1 && ms - r->accepted_ms >= 1000u) r->valid = 2;
}

const char *xr_health(xr_receiver *r, uint32_t ms) {
    poll(r, ms);
    if (!r->valid) return "STARTUP";
    if (r->valid == 2) return "STALE";
    if (r->temp_centi_c >= 7000) return "HOT";
    if (r->bus_mv < 3100) return "LOW BUS";
    return r->temp_centi_c >= 5500 ? "WARM" : "OK";
}

static uint8_t checksum(const uint8_t *p) {
    uint8_t sum = 0;
    for (unsigned i = 0; i < 6; i++) {
        sum ^= p[i];
        for (unsigned bit = 0; bit < 8; bit++)
            sum = (uint8_t)((sum << 1) ^ ((sum & 128u) ? 7u : 0u));
    }
    return sum;
}

/* Preserve a possible next header inside a damaged candidate. */
static void resync(xr_receiver *r) {
    while (r->used && (r->frame[0] != 0xA5 ||
           (r->used > 1 && r->frame[1] != 0x5A))) {
        r->used--;
        memmove(r->frame, r->frame + 1, r->used);
    }
}

void xr_feed(xr_receiver *r, const uint8_t *bytes, size_t count, uint32_t ms) {
    poll(r, ms);
    for (size_t i = 0; i < count; i++) {
        uint8_t *f = r->frame;
        r->last_byte_ms = ms;
        f[r->used++] = bytes[i];
        resync(r);
        if (r->used < sizeof r->frame) continue;
        int32_t t = (int32_t)f[4] + 256L * f[5];
        if (t >= 32768L) t -= 65536L;
        uint16_t v = (uint16_t)(f[6] + 256u * f[7]);
        if (f[2] != 1 || checksum(f + 2) != f[8] ||
            t < -4000 || t > 12500 || v > 3600) {
            r->errors++;
            f[0] = 0;
            resync(r);
            continue;
        }
        r->used = 0;
        if (r->valid == 1) {
            uint8_t delta = (uint8_t)(f[3] - r->sequence);
            if (delta == 0 || delta > 127) {
                r->errors++;
                continue;
            }
            r->dropped += delta - 1u;
        }
        r->sequence = f[3];
        r->temp_centi_c = (int16_t)t;
        r->bus_mv = v;
        r->accepted_ms = ms;
        r->valid = 1;
        r->good++;
    }
}
