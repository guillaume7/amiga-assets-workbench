#include <stdint.h>

#define WIDTH 16
#define HEIGHT 10
#define SIDE 512
#define EXPORT(name) __attribute__((export_name(#name)))

static uint8_t cells[WIDTH * HEIGHT];
static int player;
static uint8_t packed[SIDE * SIDE];
static uint8_t indices[SIDE * SIDE];

EXPORT(level) uint8_t *level(void) { return cells; }
EXPORT(position) int position(void) { return player; }
EXPORT(start) void start(void) {
    player = WIDTH + 1;
    for (int y = 0; y < HEIGHT; y++)
        for (int x = 0; x < WIDTH; x++)
            cells[y * WIDTH + x] = y == 0 || y == HEIGHT - 1 || x == 0 ||
                x == WIDTH - 1 || (x == 7 && y >= 2 && y <= 6);
}

EXPORT(paint) int paint(int index, int tile) {
    if ((unsigned)index >= sizeof cells || (unsigned)tile > 1 ||
        (index == player && tile == 1)) return 0;
    cells[index] = tile;
    return 1;
}

EXPORT(move) int move(int dx, int dy) {
    if (!((dx == 0 && (dy == -1 || dy == 1)) ||
          (dy == 0 && (dx == -1 || dx == 1)))) return 0;
    int x = player % WIDTH + dx, y = player / WIDTH + dy;
    if ((unsigned)x >= WIDTH || (unsigned)y >= HEIGHT || cells[y * WIDTH + x]) return 0;
    player = y * WIDTH + x;
    return 1;
}

EXPORT(input) uint8_t *input(void) { return packed; }
EXPORT(output) uint8_t *output(void) { return indices; }

/* Frame-major, MSB first. Each row of each bitplane starts on a word. */
EXPORT(decode) int decode(unsigned w, unsigned h, unsigned planes,
                          unsigned layout, unsigned length) {
    if (!w || w > SIDE || !h || h > SIDE || !planes || planes > 8 || layout > 2) return 0;
    unsigned stride = ((w + 15) / 16) * 2;
    if (length != stride * h * planes || length > sizeof packed) return 0;
    for (unsigned y = 0; y < h; y++) {
        for (unsigned x = 0; x < w; x++) {
            unsigned pixel = 0;
            for (unsigned p = 0; p < planes; p++) {
                unsigned row = layout == 1 ? p * h + y : y * planes + p;
                unsigned index = row * stride + x / 8;
                if (layout == 2)
                    index = y * stride * planes + (x / 16 * planes + p) * 2 + x / 8 % 2;
                unsigned bit = (packed[index] >> (7 - x % 8)) & 1;
                pixel |= bit << p;
            }
            indices[y * w + x] = pixel;
        }
    }
    return 1;
}

/* The host stages a map in input(). Reject invalid edits atomically. */
EXPORT(restore) int restore(int spawn) {
    if ((unsigned)spawn >= sizeof cells || packed[spawn]) return 0;
    for (unsigned i = 0; i < sizeof cells; i++)
        if (packed[i] > 1) return 0;
    for (unsigned i = 0; i < sizeof cells; i++) cells[i] = packed[i];
    player = spawn;
    return 1;
}
