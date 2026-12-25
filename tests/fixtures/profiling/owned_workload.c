#define _POSIX_C_SOURCE 200809L
#include <stdint.h>
#include <string.h>
#include <time.h>

volatile uint64_t workload_result;

__attribute__((noinline)) void burn_cpu(void) {
    uint64_t value = 1;
    for (unsigned int i = 0; i < 1000000; ++i) {
        value = value * 6364136223846793005ULL + 1442695040888963407ULL;
    }
    workload_result = value;
}

__attribute__((noinline)) void wait_slice(void) {
    const struct timespec pause = {0, 20000000};
    nanosleep(&pause, 0);
}

int main(int argc, char **argv) {
    if (argc != 2) return 2;
    if (!strcmp(argv[1], "on_cpu")) {
        for (;;) burn_cpu();
    }
    if (!strcmp(argv[1], "off_cpu")) {
        for (;;) wait_slice();
    }
    return 2;
}
