/* Host-only demo. Input lines contain milliseconds, then zero or more hex bytes. */
#include "telemetry.h"
#include <stdio.h>
#include <inttypes.h>
#include <stdlib.h>
#include <errno.h>
#include <string.h>

int main(void) {
    char line[1024];
    xr_receiver r;
    xr_init(&r);
    puts("ms,health,temp_centi_c,bus_mv,sequence,ageMs,good,errors,dropped,timeouts");
    while (fgets(line, sizeof line, stdin)) {
        char *end;
        if (!strchr(line, '\n') && !feof(stdin)) return 2;
        errno = 0;
        unsigned long t = strtoul(line, &end, 10);
        if (errno || t > UINT32_MAX || end == line || line[0] == '-') return 2;
        uint32_t ms = (uint32_t)t;
        char *p = strtok(end, " \t\r\n");
        while (p) {
            unsigned long x = strtoul(p, &end, 16);
            if (*end || x > 255 || strlen(p) != 2) return 2;
            uint8_t byte = (uint8_t)x;
            xr_feed(&r, &byte, 1, ms);
            p = strtok(NULL, " \t\r\n");
        }
        printf("%" PRIu32 ",%s,", ms, xr_health(&r, ms));
        if (r.valid) printf("%d,%u,%u,%" PRIu32 ",", (int)r.temp_centi_c,
                            (unsigned)r.bus_mv, (unsigned)r.sequence, ms - r.accepted_ms);
        else printf(",,,,");
        printf("%" PRIu32 ",%" PRIu32 ",%" PRIu32 ",%" PRIu32 "\n",
               r.good, r.errors, r.dropped, r.timeouts);
    }
    return ferror(stdin) ? 2 : 0;
}
