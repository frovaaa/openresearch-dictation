#include "transcribe.h"
#define DR_WAV_IMPLEMENTATION
#include "dr_wav.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(int argc, char **argv) {
    if (argc != 2) return 2;
    struct transcribe_session *session = NULL;
    if (transcribe_open(argv[1], NULL, NULL, &session) != TRANSCRIBE_OK) return 3;
    char *line = NULL;
    size_t cap = 0;
    puts("OR/READY");
    fflush(stdout);
    while (getline(&line, &cap, stdin) >= 0) {
        if (!strncmp(line, "QUIT", 4)) break;
        line[strcspn(line, "\r\n")] = 0;
        unsigned ch = 0, rate = 0;
        drwav_uint64 frames = 0;
        float *pcm = drwav_open_file_and_read_pcm_frames_f32(line, &ch, &rate, &frames, NULL);
        if (!pcm || rate != 16000 || ch != 1 || frames == 0 || frames > 960000 ||
            transcribe_run(session, pcm, (int)frames, NULL) != TRANSCRIBE_OK) {
            puts("OR/ERROR");
        } else {
            const char *s = transcribe_full_text(session);
            fputs("OR/TEXT ", stdout);
            for (; s && *s; ++s) putchar(*s == '\r' || *s == '\n' ? ' ' : (unsigned char)*s);
            putchar('\n');
        }
        if (pcm) drwav_free(pcm, NULL);
        fflush(stdout);
    }
    free(line);
    transcribe_close(session);
    return 0;
}
