Optional worker links https://github.com/handy-computer/transcribe.cpp
at fcdf11ce393741db1bf7a84c9d3b6d74c6684866. To reproduce, copy or-worker.c
to examples/hello/ in that checkout, then append these three lines to its
CMakeLists.txt:

    add_executable(or-dictation-worker examples/hello/or-worker.c)
    target_include_directories(or-dictation-worker PRIVATE examples/common)
    target_link_libraries(or-dictation-worker PRIVATE transcribe)

Configure Release with CMAKE_OSX_DEPLOYMENT_TARGET=14.0, BUILD_SHARED_LIBS=OFF, TRANSCRIBE_BUILD_EXAMPLES=OFF,
TRANSCRIBE_BUILD_TESTS=OFF and GGML_METAL_EMBED_LIBRARY=ON. Build target
or-dictation-worker, then copy build/bin/or-dictation-worker to vendor/.
The worker accepts 16 kHz mono WAV file paths over private stdin, only
from the preview process. There is no separate listening service.
