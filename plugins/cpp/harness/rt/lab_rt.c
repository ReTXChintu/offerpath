/*
 * The runtime linked into every check program of the C and C++ plugins.
 *
 * It owns three things:
 *
 * 1. The checks. A step's checks file registers each CHECK("label") block
 *    (rt/lab.h). The harness starts the program once with "--list" and then
 *    once per check with its number, each time in a fresh WebAssembly
 *    instance, so a crash or a leak in one check can't touch the next.
 *
 * 2. A checked heap. malloc, calloc, realloc, free (and C++'s new and delete,
 *    rt/lab_rt_cxx.cpp) are defined here, not taken from libc:
 *      - every block has guard bytes before and after it; a write past either
 *        end is reported when the block is freed or the check ends;
 *      - new memory is filled with 0xCD and freed memory with 0xDD, and freed
 *        memory is never handed out again, so a use after free reads the same
 *        obvious garbage every time and a write after free is noticed;
 *      - free() of a pointer that was freed before, that points into the
 *        middle of a block, or that never came from malloc is reported;
 *      - realloc always moves the block, so a pointer kept from before stops working;
 *      - when a check ends, blocks that can't be reached any more are leaks (the
 *        way LeakSanitizer decides: globals, the stack and reachable blocks
 *        are scanned for pointers; a cycle of shared_ptrs nobody holds is one).
 *    The common string functions (strlen, strcpy, memcpy, ...) are wrapped at
 *    link time: a NULL argument, a write past the end of a heap block or a
 *    read of freed memory is reported at once, with the function's name.
 *
 * 3. Undefined behaviour. The code is compiled with -fsanitize=undefined; the
 *    handlers below turn each report into one line with the line number.
 *
 * Everything is reported to the harness through four imported functions
 * (module "lab"); the harness writes the messages the learner reads.
 */
#include <stdarg.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define LAB_IMPORT(name) __attribute__((import_module("lab"), import_name(#name)))

/* The harness's side. */
LAB_IMPORT(list) void lab_h_list(int index, const char *label, int line);
LAB_IMPORT(fail)
void lab_h_fail(int kind, const char *message, const char *expected, const char *got, int alloc_id);
LAB_IMPORT(note) void lab_h_note(const char *text);
LAB_IMPORT(alloc) void lab_h_alloc(int alloc_id);
LAB_IMPORT(done) void lab_h_done(int ok);

/* Kinds of failure, as harness/index.mjs knows them. */
enum {
  LAB_EXPECT = 0, /* an EXPECT_* in the checks */
  LAB_MEMORY = 1, /* the checked heap */
  LAB_UB = 2,     /* undefined behaviour */
  LAB_LEAK = 3,
  LAB_FATAL = 4, /* abort, a failed assert, a libc++ assertion */
};

/* ------------------------------------------------------------------ checks */

typedef void (*lab_check_fn)(void);

#define LAB_MAX_CHECKS 96
static struct {
  const char *label;
  lab_check_fn fn;
  int line;
} lab_checks[LAB_MAX_CHECKS];
static int lab_check_count;
static int lab_failures;
static int lab_running;

void lab_register(const char *label, lab_check_fn fn, int line) {
  if (lab_check_count >= LAB_MAX_CHECKS) return;
  /* Keep them in the order they are written in the checks file. */
  int i = lab_check_count++;
  while (i > 0 && lab_checks[i - 1].line > line) {
    lab_checks[i] = lab_checks[i - 1];
    i--;
  }
  lab_checks[i].label = label;
  lab_checks[i].fn = fn;
  lab_checks[i].line = line;
}

static void lab_report(int kind, int alloc_id, const char *expected, const char *got,
                       const char *message) {
  lab_failures++;
  lab_h_fail(kind, message, expected, got, alloc_id);
}

/* Used by the EXPECT_* macros: the first failure is the check's message. */
int lab_failed(void) { return lab_failures > 0; }

void lab_fail(const char *expected, const char *got, const char *message) {
  lab_report(LAB_EXPECT, 0, expected, got, message);
}

void lab_failf(const char *format, ...) {
  char text[600];
  va_list args;
  va_start(args, format);
  vsnprintf(text, sizeof text, format, args);
  va_end(args);
  lab_report(LAB_EXPECT, 0, NULL, NULL, text);
}

void lab_note(const char *format, ...) {
  char text[600];
  va_list args;
  va_start(args, format);
  vsnprintf(text, sizeof text, format, args);
  va_end(args);
  lab_h_note(text);
}

/* Reports and stops the check: used where going on would only crash. */
static _Noreturn void lab_die(int kind, int alloc_id, const char *format, ...) {
  char text[600];
  va_list args;
  va_start(args, format);
  vsnprintf(text, sizeof text, format, args);
  va_end(args);
  lab_report(kind, alloc_id, NULL, NULL, text);
  __builtin_trap();
}

/* "main.c" from "./main.c" or a longer path. */
static const char *lab_base(const char *file) {
  if (!file) return "";
  const char *base = file;
  for (const char *p = file; *p; p++)
    if (*p == '/' || *p == '\\') base = p + 1;
  return base;
}

/* "line 12" for the learner's file, "checks.c line 12" for any other. */
static const char *lab_where(const char *file, int line, char *out, size_t n) {
  const char *base = lab_base(file);
  if (line <= 0) out[0] = 0;
  else if (!strncmp(base, "main.", 5) || !*base) snprintf(out, n, "line %d", line);
  else snprintf(out, n, "%s line %d", base, line);
  return out;
}

/* -------------------------------------------------------------------- heap */

#define LAB_LIVE 0xA110C8EDu
#define LAB_FREED 0xF4EEDB0Cu
#define LAB_GUARD 16u
#define LAB_GUARD_BYTE 0xFD
#define LAB_NEW_BYTE 0xCD
#define LAB_FREED_BYTE 0xDD
#define LAB_PAGE 65536u

enum { LAB_BY_MALLOC = 0, LAB_BY_NEW = 1, LAB_BY_NEW_ARRAY = 2 };

typedef struct lab_block {
  uint32_t magic;
  uint32_t size; /* the bytes the program asked for */
  uint32_t id;
  uint32_t alloc_line;
  uint32_t free_line;
  const char *alloc_file;
  const char *free_file;
  uint8_t kind;
  uint8_t marked;
  uint8_t in_check;
  uint8_t pad;
} lab_block;

extern unsigned char __heap_base;
extern unsigned char __global_base;
extern unsigned char __data_end;
extern unsigned char __stack_high;

static uintptr_t lab_brk;      /* the next free byte */
static uintptr_t lab_limit;    /* the end of the memory we have */
static lab_block **lab_index;  /* every block, in address order */
static uint32_t lab_index_len;
static uint32_t lab_index_cap;
static uint32_t lab_next_id = 1;
static uint32_t lab_live_count;
static uint32_t lab_live_size;
static uint32_t lab_alloc_calls;
static uint32_t lab_free_calls;
static uint32_t lab_realloc_calls;
static int lab_out_of_memory;

/* Where the pointers above are kept from the leak scan: it must not find blocks through them. */
static int lab_is_runtime_data(uintptr_t address);

static unsigned char *lab_user(const lab_block *b) {
  return (unsigned char *)b + sizeof(lab_block) + LAB_GUARD;
}

/* Raw memory from the end of the WebAssembly memory; never given back. */
static void *lab_raw(size_t bytes, size_t align) {
  if (!lab_brk) {
    lab_brk = ((uintptr_t)&__heap_base + 15u) & ~(uintptr_t)15u;
    lab_limit = (uintptr_t)__builtin_wasm_memory_size(0) * LAB_PAGE;
  }
  uintptr_t start = (lab_brk + (align - 1)) & ~(uintptr_t)(align - 1);
  if (bytes > 0x7fffffffu || start + bytes < start) return NULL;
  uintptr_t end = start + bytes;
  if (end > lab_limit) {
    size_t pages = (end - lab_limit + LAB_PAGE - 1) / LAB_PAGE;
    if (__builtin_wasm_memory_grow(0, pages) == (size_t)-1) return NULL;
    lab_limit += pages * LAB_PAGE;
  }
  lab_brk = end;
  return (void *)start;
}

static int lab_index_add(lab_block *b) {
  if (lab_index_len == lab_index_cap) {
    uint32_t cap = lab_index_cap ? lab_index_cap * 2 : 4096;
    lab_block **bigger = lab_raw(cap * sizeof *bigger, 16);
    if (!bigger) return 0;
    if (lab_index_len) __builtin_memcpy(bigger, lab_index, lab_index_len * sizeof *bigger);
    lab_index = bigger;
    lab_index_cap = cap;
  }
  lab_index[lab_index_len++] = b;
  return 1;
}

/* The block whose bytes (header, guards or data) hold this address. */
static lab_block *lab_find(uintptr_t address) {
  uint32_t lo = 0, hi = lab_index_len;
  while (lo < hi) {
    uint32_t mid = lo + (hi - lo) / 2;
    if ((uintptr_t)lab_index[mid] <= address) lo = mid + 1;
    else hi = mid;
  }
  if (!lo) return NULL;
  lab_block *b = lab_index[lo - 1];
  uintptr_t end = (uintptr_t)lab_user(b) + b->size + LAB_GUARD;
  return address < end ? b : NULL;
}

static const char *lab_made_by(const lab_block *b) {
  return b->kind == LAB_BY_NEW ? "new" : b->kind == LAB_BY_NEW_ARRAY ? "new[]" : "malloc";
}

/* "the 16-byte block allocated at line 12" */
static const char *lab_describe(const lab_block *b, char *out, size_t n) {
  char where[80];
  lab_where(b->alloc_file, (int)b->alloc_line, where, sizeof where);
  if (where[0]) snprintf(out, n, "the %u-byte block allocated at %s", b->size, where);
  else snprintf(out, n, "a %u-byte block from %s", b->size, lab_made_by(b));
  return out;
}

/* Reports a write before or after a block's bytes; returns 1 when the guards are whole. */
static int lab_check_guards(lab_block *b) {
  unsigned char *user = lab_user(b);
  char what[160];
  int after = 0, before = 0;
  for (uint32_t i = 0; i < LAB_GUARD; i++) {
    if (user[b->size + i] != LAB_GUARD_BYTE) after = (int)i + 1;
    if (user[-1 - (int)i] != LAB_GUARD_BYTE) before = (int)i + 1;
  }
  if (!after && !before) return 1;
  lab_describe(b, what, sizeof what);
  if (after) {
    char text[400];
    snprintf(text, sizeof text,
             "Heap buffer overflow: your code wrote %s%d byte%s past the end of %s. "
             "Check the size you allocate (a string needs one more byte for its '\\0') "
             "and the last index you write.",
             after == (int)LAB_GUARD ? "at least " : "", after, after == 1 ? "" : "s", what);
    lab_report(LAB_MEMORY, (int)b->id, NULL, NULL, text);
  }
  if (before) {
    char text[400];
    snprintf(text, sizeof text,
             "Heap buffer underflow: your code wrote %d byte%s before the start of %s. "
             "Is an index negative?",
             before, before == 1 ? "" : "s", what);
    lab_report(LAB_MEMORY, (int)b->id, NULL, NULL, text);
  }
  /* Mend the guards so one mistake is reported once. */
  __builtin_memset(user + b->size, LAB_GUARD_BYTE, LAB_GUARD);
  __builtin_memset(user - LAB_GUARD, LAB_GUARD_BYTE, LAB_GUARD);
  return 0;
}

void *lab_rt_alloc(size_t size, size_t align, int kind, const char *file, int line) {
  lab_alloc_calls++;
  if (align < 16) align = 16;
  size_t padded = (size + LAB_GUARD + 15u) & ~(size_t)15u;
  if (padded < size) return NULL;
  /* The header and the front guard sit right before the user's bytes, wherever the alignment puts them. */
  size_t head = sizeof(lab_block) + LAB_GUARD;
  unsigned char *raw = lab_raw(head + align + padded, 16);
  if (!raw || lab_index_len >= 0x7fffffffu) {
    /* One impossible request is a fair test of "malloc returned NULL"; running out bit by bit is worth a note. */
    if (size < 64u * 1024u * 1024u && !lab_out_of_memory++)
      lab_h_note("The checked heap is out of memory: your code asked for more than 128 MB in "
                 "total, so malloc returned NULL. (Freed memory is not used again here, so a "
                 "loop that allocates without end also arrives at this point.)");
    return NULL;
  }
  uintptr_t user = ((uintptr_t)raw + head + (align - 1)) & ~(uintptr_t)(align - 1);
  lab_block *b = (lab_block *)(user - head);
  b->magic = LAB_LIVE;
  b->size = (uint32_t)size;
  b->id = lab_next_id++;
  b->alloc_line = line > 0 ? (uint32_t)line : 0;
  b->free_line = 0;
  b->alloc_file = file;
  b->free_file = NULL;
  b->kind = (uint8_t)kind;
  b->marked = 0;
  b->in_check = (uint8_t)lab_running;
  b->pad = 0;
  if (!lab_index_add(b)) return NULL;
  __builtin_memset((void *)(user - LAB_GUARD), LAB_GUARD_BYTE, LAB_GUARD);
  __builtin_memset((void *)user, LAB_NEW_BYTE, size);
  __builtin_memset((void *)(user + size), LAB_GUARD_BYTE, LAB_GUARD);
  lab_live_count++;
  lab_live_size += (uint32_t)size;
  if (lab_running && b->id < 6000) lab_h_alloc((int)b->id);
  return (void *)user;
}

static const char *lab_region(uintptr_t address) {
  if (address == 0xDDDDDDDDu)
    return "it is 0xDDDDDDDD, a pointer read from memory that was already freed (a use after free: "
           "read what you need from a block before you free it)";
  if (address == 0xCDCDCDCDu)
    return "it is 0xCDCDCDCD, a pointer read from malloc'd memory that was never set";
  if (address < (uintptr_t)&__stack_high) return "it points into the stack (a local variable or array)";
  if (address < (uintptr_t)&__heap_base)
    return "it points to a global, a static variable or a string literal";
  return "it is not a pointer malloc returned (uninitialised, or already changed?)";
}

/* The block `p` is the start of, or NULL after reporting why `call` can't take it. */
static lab_block *lab_owned(void *p, const char *call, const char *file, int line) {
  uintptr_t address = (uintptr_t)p;
  char where[80], what[160], at[100];
  lab_where(file, line, where, sizeof where);
  snprintf(at, sizeof at, "%s%s", where[0] ? " at " : "", where);
  lab_block *b = lab_find(address);
  if (!b || address < (uintptr_t)lab_user(b) - LAB_GUARD) {
    lab_die(LAB_MEMORY, 0, "Invalid %s%s: this pointer did not come from malloc: %s.", call, at,
            lab_region(address));
  }
  lab_describe(b, what, sizeof what);
  if (address != (uintptr_t)lab_user(b)) {
    long offset = (long)address - (long)(uintptr_t)lab_user(b);
    lab_die(LAB_MEMORY, (int)b->id,
            "Invalid %s%s: the pointer is %ld byte%s %s the start of %s. %s needs the exact "
            "pointer malloc returned.",
            call, at, offset < 0 ? -offset : offset, (offset == 1 || offset == -1) ? "" : "s",
            offset < 0 ? "before" : "past", what, call);
  }
  if (b->magic == LAB_FREED) {
    char freed[80];
    lab_where(b->free_file, (int)b->free_line, freed, sizeof freed);
    if (!strcmp(call, "free()") || !strcmp(call, "delete") || !strcmp(call, "delete[]"))
      lab_die(LAB_MEMORY, (int)b->id, "Double free%s: %s was already freed%s%s.", at, what,
              freed[0] ? " at " : "", freed);
    lab_die(LAB_MEMORY, (int)b->id, "Use after free%s: %s on %s, which was freed%s%s.", at, call,
            what, freed[0] ? " at " : "", freed);
  }
  if (b->magic != LAB_LIVE)
    lab_die(LAB_MEMORY, (int)b->id,
            "Heap corruption%s: the bookkeeping in front of %s was overwritten. Something wrote "
            "far outside its own block.",
            at, what);
  return b;
}

void lab_rt_free(void *p, int kind, const char *file, int line) {
  if (!p) return;
  lab_free_calls++;
  const char *call = kind == LAB_BY_NEW ? "delete" : kind == LAB_BY_NEW_ARRAY ? "delete[]" : "free()";
  lab_block *b = lab_owned(p, call, file, line);
  if (b->kind != kind) {
    char where[80], text[400];
    lab_where(b->alloc_file, (int)b->alloc_line, where, sizeof where);
    snprintf(text, sizeof text,
             "Mismatched release: memory from %s (%u bytes%s%s) is released with %s. "
             "malloc pairs with free, new with delete, new[] with delete[].",
             lab_made_by(b), b->size, where[0] ? ", allocated at " : "", where, call);
    lab_report(LAB_MEMORY, (int)b->id, NULL, NULL, text);
  }
  lab_check_guards(b);
  b->magic = LAB_FREED;
  b->free_file = file;
  b->free_line = line > 0 ? (uint32_t)line : 0;
  __builtin_memset(lab_user(b), LAB_FREED_BYTE, b->size);
  lab_live_count--;
  lab_live_size -= b->size;
}

void *lab_rt_realloc(void *p, size_t size, const char *file, int line) {
  lab_realloc_calls++;
  if (!p) return lab_rt_alloc(size, 16, LAB_BY_MALLOC, file, line);
  lab_block *b = lab_owned(p, "realloc()", file, line);
  if (!size) {
    lab_rt_free(p, LAB_BY_MALLOC, file, line);
    return NULL;
  }
  /* Always a new block: the old pointer must not be used again, and here it never works. */
  void *fresh = lab_rt_alloc(size, 16, LAB_BY_MALLOC, file, line);
  if (!fresh) return NULL; /* the old block stays valid, as the standard says */
  lab_alloc_calls--;
  __builtin_memcpy(fresh, p, b->size < size ? b->size : size);
  lab_free_calls--;
  lab_rt_free(p, b->kind, file, line);
  return fresh;
}

/* The C library's names. */
void *malloc(size_t size) { return lab_rt_alloc(size, 16, LAB_BY_MALLOC, NULL, 0); }
void free(void *p) { lab_rt_free(p, LAB_BY_MALLOC, NULL, 0); }
void *realloc(void *p, size_t size) { return lab_rt_realloc(p, size, NULL, 0); }

static void *lab_calloc(size_t count, size_t size, const char *file, int line) {
  size_t total;
  if (__builtin_mul_overflow(count, size, &total)) return NULL;
  void *p = lab_rt_alloc(total, 16, LAB_BY_MALLOC, file, line);
  if (p) __builtin_memset(p, 0, total);
  return p;
}
void *calloc(size_t count, size_t size) { return lab_calloc(count, size, NULL, 0); }

void *aligned_alloc(size_t align, size_t size) {
  if (!align || (align & (align - 1)) || align > 65536) return NULL;
  return lab_rt_alloc(size, align, LAB_BY_MALLOC, NULL, 0);
}
void *memalign(size_t align, size_t size) { return aligned_alloc(align, size); }
int posix_memalign(void **out, size_t align, size_t size) {
  void *p = aligned_alloc(align, size);
  if (!p) return 12; /* ENOMEM */
  *out = p;
  return 0;
}
size_t malloc_usable_size(void *p) {
  lab_block *b = p ? lab_find((uintptr_t)p) : NULL;
  return b && (uintptr_t)p == (uintptr_t)lab_user(b) ? b->size : 0;
}

/* The same with the caller's line: C files get these through rt/lab_lines.h. */
void *lab_malloc_at(size_t size, const char *file, int line) {
  return lab_rt_alloc(size, 16, LAB_BY_MALLOC, file, line);
}
void *lab_calloc_at(size_t count, size_t size, const char *file, int line) {
  return lab_calloc(count, size, file, line);
}
void *lab_realloc_at(void *p, size_t size, const char *file, int line) {
  return lab_rt_realloc(p, size, file, line);
}
void lab_free_at(void *p, const char *file, int line) {
  lab_rt_free(p, LAB_BY_MALLOC, file, line);
}

/* What the checks may ask about the heap. */
int lab_live_blocks(void) { return (int)lab_live_count; }
int lab_live_bytes(void) { return (int)lab_live_size; }
int lab_alloc_count(void) { return (int)lab_alloc_calls; }
int lab_free_count(void) { return (int)lab_free_calls; }
int lab_realloc_count(void) { return (int)lab_realloc_calls; }

/* The size of the live block `p` starts, or -1. */
long lab_block_size(const void *p) {
  lab_block *b = p ? lab_find((uintptr_t)p) : NULL;
  return b && b->magic == LAB_LIVE && (uintptr_t)p == (uintptr_t)lab_user(b) ? (long)b->size : -1;
}

/* 1 when `p` points into memory that is still allocated (or is not heap memory at all). */
int lab_is_live(const void *p) {
  lab_block *b = p ? lab_find((uintptr_t)p) : NULL;
  return !b || b->magic == LAB_LIVE;
}

/* 1 when `p` points into a heap block, live or freed. */
int lab_is_heap(const void *p) { return p && lab_find((uintptr_t)p) != NULL; }

/* ------------------------------------------------- wrapped string functions */

#define LAB_REAL(name) __real_##name

size_t LAB_REAL(strlen)(const char *);
char *LAB_REAL(strcpy)(char *, const char *);
char *LAB_REAL(strncpy)(char *, const char *, size_t);
char *LAB_REAL(strcat)(char *, const char *);
char *LAB_REAL(strncat)(char *, const char *, size_t);
int LAB_REAL(strcmp)(const char *, const char *);
int LAB_REAL(strncmp)(const char *, const char *, size_t);
char *LAB_REAL(strchr)(const char *, int);
char *LAB_REAL(strrchr)(const char *, int);
char *LAB_REAL(strstr)(const char *, const char *);
void *LAB_REAL(memcpy)(void *, const void *, size_t);
void *LAB_REAL(memmove)(void *, const void *, size_t);
void *LAB_REAL(memset)(void *, int, size_t);
int LAB_REAL(memcmp)(const void *, const void *, size_t);

static void lab_not_null(const void *p, const char *call, const char *which) {
  if (!p) lab_die(LAB_MEMORY, 0, "%s: the %s is NULL. Check the pointer before you use it.", call, which);
  if ((uintptr_t)p == 0xDDDDDDDDu)
    lab_die(LAB_MEMORY, 0,
            "%s: the %s is 0xDDDDDDDD, a pointer read from freed memory (use after free).", call,
            which);
  if ((uintptr_t)p == 0xCDCDCDCDu)
    lab_die(LAB_MEMORY, 0,
            "%s: the %s is 0xCDCDCDCD, a pointer read from malloc'd memory that was never set.",
            call, which);
}

/* `bytes` bytes at `p` are read (write = 0) or written (write = 1) by `call`. */
static void lab_range(const void *p, size_t bytes, int write, const char *call) {
  if (!bytes || !lab_running) return;
  lab_block *b = lab_find((uintptr_t)p);
  if (!b) return;
  char what[160];
  lab_describe(b, what, sizeof what);
  if (b->magic == LAB_FREED)
    lab_die(LAB_MEMORY, (int)b->id, "Use after free: %s %s %s, which was already freed.", call,
            write ? "writes to" : "reads", what);
  uintptr_t start = (uintptr_t)lab_user(b);
  uintptr_t at = (uintptr_t)p;
  if (at < start || at > start + b->size) return; /* the guards notice that */
  size_t left = start + b->size - at;
  if (bytes > left)
    lab_die(LAB_MEMORY, (int)b->id,
            "Heap buffer overflow: %s %s %zu byte%s, but only %zu %s left in %s.", call,
            write ? "writes" : "reads", bytes, bytes == 1 ? "" : "s", left,
            left == 1 ? "is" : "are", what);
}

/* The length of the string at `s`, checked against its heap block when it is in one. */
static size_t lab_string(const char *s, const char *call, const char *which) {
  lab_not_null(s, call, which);
  lab_block *b = lab_running ? lab_find((uintptr_t)s) : NULL;
  if (b && b->magic == LAB_FREED) lab_range(s, 1, 0, call);
  if (b && b->magic == LAB_LIVE) {
    uintptr_t start = (uintptr_t)lab_user(b);
    if ((uintptr_t)s >= start && (uintptr_t)s <= start + b->size) {
      size_t left = start + b->size - (uintptr_t)s;
      if (!__builtin_memchr(s, 0, left)) {
        char what[160];
        lab_describe(b, what, sizeof what);
        lab_die(LAB_MEMORY, (int)b->id,
                "%s: the string has no terminating '\\0' inside %s, so %s reads past its end.",
                call, what, call);
      }
    }
  }
  return LAB_REAL(strlen)(s);
}

size_t __wrap_strlen(const char *s) { return lab_string(s, "strlen", "string"); }

char *__wrap_strcpy(char *dst, const char *src) {
  lab_not_null(dst, "strcpy", "destination");
  size_t n = lab_string(src, "strcpy", "source");
  lab_range(dst, n + 1, 1, "strcpy");
  return LAB_REAL(strcpy)(dst, src);
}

char *__wrap_strncpy(char *dst, const char *src, size_t n) {
  lab_not_null(dst, "strncpy", "destination");
  lab_not_null(src, "strncpy", "source");
  lab_range(dst, n, 1, "strncpy");
  return LAB_REAL(strncpy)(dst, src, n);
}

char *__wrap_strcat(char *dst, const char *src) {
  size_t have = lab_string(dst, "strcat", "destination");
  size_t n = lab_string(src, "strcat", "source");
  lab_range(dst, have + n + 1, 1, "strcat");
  return LAB_REAL(strcat)(dst, src);
}

char *__wrap_strncat(char *dst, const char *src, size_t n) {
  size_t have = lab_string(dst, "strncat", "destination");
  lab_not_null(src, "strncat", "source");
  size_t add = 0;
  while (add < n && src[add]) add++;
  lab_range(dst, have + add + 1, 1, "strncat");
  return LAB_REAL(strncat)(dst, src, n);
}

int __wrap_strcmp(const char *a, const char *b) {
  lab_string(a, "strcmp", "first string");
  lab_string(b, "strcmp", "second string");
  return LAB_REAL(strcmp)(a, b);
}

int __wrap_strncmp(const char *a, const char *b, size_t n) {
  if (n) {
    lab_not_null(a, "strncmp", "first string");
    lab_not_null(b, "strncmp", "second string");
  }
  return LAB_REAL(strncmp)(a, b, n);
}

char *__wrap_strchr(const char *s, int c) {
  lab_string(s, "strchr", "string");
  return LAB_REAL(strchr)(s, c);
}

char *__wrap_strrchr(const char *s, int c) {
  lab_string(s, "strrchr", "string");
  return LAB_REAL(strrchr)(s, c);
}

char *__wrap_strstr(const char *s, const char *find) {
  lab_string(s, "strstr", "string");
  lab_string(find, "strstr", "text to find");
  return LAB_REAL(strstr)(s, find);
}

void *__wrap_memcpy(void *dst, const void *src, size_t n) {
  if (n) {
    lab_not_null(dst, "memcpy", "destination");
    lab_not_null(src, "memcpy", "source");
    lab_range(src, n, 0, "memcpy");
    lab_range(dst, n, 1, "memcpy");
    uintptr_t d = (uintptr_t)dst, s = (uintptr_t)src;
    if (lab_running && d != s && ((d < s && d + n > s) || (s < d && s + n > d)))
      lab_die(LAB_UB, 0,
              "memcpy: the source and the destination overlap, which is undefined behaviour. "
              "Use memmove when the two ranges can overlap.");
  }
  return LAB_REAL(memmove)(dst, src, n);
}

void *__wrap_memmove(void *dst, const void *src, size_t n) {
  if (n) {
    lab_not_null(dst, "memmove", "destination");
    lab_not_null(src, "memmove", "source");
    lab_range(src, n, 0, "memmove");
    lab_range(dst, n, 1, "memmove");
  }
  return LAB_REAL(memmove)(dst, src, n);
}

void *__wrap_memset(void *dst, int value, size_t n) {
  if (n) {
    lab_not_null(dst, "memset", "destination");
    lab_range(dst, n, 1, "memset");
  }
  return LAB_REAL(memset)(dst, value, n);
}

int __wrap_memcmp(const void *a, const void *b, size_t n) {
  if (n) {
    lab_not_null(a, "memcmp", "first pointer");
    lab_not_null(b, "memcmp", "second pointer");
    lab_range(a, n, 0, "memcmp");
    lab_range(b, n, 0, "memcmp");
  }
  return LAB_REAL(memcmp)(a, b, n);
}

char *lab_strdup_at(const char *s, const char *file, int line) {
  size_t n = lab_string(s, "strdup", "string");
  char *copy = lab_rt_alloc(n + 1, 16, LAB_BY_MALLOC, file, line);
  if (copy) __builtin_memcpy(copy, s, n + 1);
  return copy;
}
char *strdup(const char *s) { return lab_strdup_at(s, NULL, 0); }

/* ----------------------------------------------------- the end of a check */

/* Marks every live block a pointer in [from, to) reaches, and what those blocks reach. */
static void lab_scan(uintptr_t from, uintptr_t to, lab_block **stack, uint32_t *top) {
  from = (from + 3u) & ~(uintptr_t)3u;
  for (uintptr_t at = from; at + sizeof(uintptr_t) <= to; at += sizeof(uintptr_t)) {
    if (lab_is_runtime_data(at)) continue;
    uintptr_t value = *(const uintptr_t *)at;
    if (value < (uintptr_t)&__heap_base || value >= lab_brk) continue;
    lab_block *b = lab_find(value);
    if (!b || b->magic != LAB_LIVE || b->marked) continue;
    if (value < (uintptr_t)lab_user(b) || value > (uintptr_t)lab_user(b) + b->size) continue;
    b->marked = 1;
    stack[(*top)++] = b;
  }
}

static int lab_is_runtime_data(uintptr_t address) {
  return address == (uintptr_t)&lab_index || address == (uintptr_t)&lab_brk ||
         address == (uintptr_t)&lab_limit;
}

/* Guards of live blocks, writes into freed blocks, then leaks. */
static void lab_end_of_check(void) {
  char what[160], text[500];
  int reported = 0;
  for (uint32_t i = 0; i < lab_index_len && reported < 4; i++) {
    lab_block *b = lab_index[i];
    if (b->magic == LAB_LIVE) {
      if (!lab_check_guards(b)) reported++;
    } else if (b->magic == LAB_FREED) {
      const unsigned char *user = lab_user(b);
      uint32_t changed = 0, first = 0;
      for (uint32_t k = 0; k < b->size; k++)
        if (user[k] != LAB_FREED_BYTE) {
          if (!changed) first = k;
          changed++;
        }
      if (changed) {
        char freed[80];
        lab_where(b->free_file, (int)b->free_line, freed, sizeof freed);
        snprintf(text, sizeof text,
                 "Use after free: your code wrote to %s after it was freed%s%s (%u byte%s changed, "
                 "the first at offset %u). A pointer to freed memory must not be used again.",
                 lab_describe(b, what, sizeof what), freed[0] ? " at " : "", freed, changed,
                 changed == 1 ? "" : "s", first);
        lab_report(LAB_MEMORY, (int)b->id, NULL, NULL, text);
        reported++;
      }
    }
  }

  /* Leaks: live blocks made during the check that nothing points to any more. */
  uint32_t live = 0;
  for (uint32_t i = 0; i < lab_index_len; i++) {
    lab_index[i]->marked = 0;
    if (lab_index[i]->magic == LAB_LIVE) live++;
  }
  if (!live) return;
  lab_block **stack = lab_raw((live + 1) * sizeof *stack, 16);
  if (!stack) return;
  uint32_t top = 0;
  lab_scan((uintptr_t)&__global_base, (uintptr_t)&__data_end, stack, &top);
  lab_scan((uintptr_t)__builtin_frame_address(0), (uintptr_t)&__stack_high, stack, &top);
  while (top) {
    lab_block *b = stack[--top];
    lab_scan((uintptr_t)lab_user(b), (uintptr_t)lab_user(b) + b->size, stack, &top);
  }
  uint32_t leaked = 0, leaked_bytes = 0;
  lab_block *first = NULL;
  for (uint32_t i = 0; i < lab_index_len; i++) {
    lab_block *b = lab_index[i];
    if (b->magic != LAB_LIVE || b->marked || !b->in_check) continue;
    if (!first) first = b;
    leaked++;
    leaked_bytes += b->size;
  }
  if (!leaked) return;
  char where[80];
  lab_where(first->alloc_file, (int)first->alloc_line, where, sizeof where);
  const char *undo = first->kind == LAB_BY_MALLOC ? "freed" : "deleted";
  if (leaked == 1)
    snprintf(text, sizeof text,
             "Memory leak: %u byte%s allocated%s%s with %s were never %s, and no pointer the "
             "program still holds leads to them.",
             first->size, first->size == 1 ? "" : "s", where[0] ? " at " : "", where,
             lab_made_by(first), undo);
  else
    snprintf(text, sizeof text,
             "Memory leak: %u blocks (%u bytes) were never %s, and no pointer the program still "
             "holds leads to them. The first has %u byte%s%s%s.",
             leaked, leaked_bytes, undo, first->size, first->size == 1 ? "" : "s",
             where[0] ? ", allocated at " : "", where);
  lab_report(LAB_LEAK, (int)first->id, NULL, NULL, text);
}

/* EXPECT_ALL_FREED(): every block made since the check began is freed. */
int lab_blocks_in_check(void) {
  int n = 0;
  for (uint32_t i = 0; i < lab_index_len; i++)
    if (lab_index[i]->magic == LAB_LIVE && lab_index[i]->in_check) n++;
  return n;
}

/* ---------------------------------------------------- undefined behaviour */

typedef struct {
  const char *file;
  uint32_t line;
  uint32_t column;
} lab_source;

typedef struct {
  uint16_t kind; /* 0 integer, 1 float */
  uint16_t info; /* integers: (log2(bits) << 1) | signed */
  char name[1];
} lab_type;

static int lab_type_bits(const lab_type *t) { return 1 << (t->info >> 1); }
static int lab_type_signed(const lab_type *t) { return t->kind == 0 && (t->info & 1); }

/* A value as the sanitizer passes it: in the word when it fits, else behind a pointer. */
static const char *lab_value(const lab_type *t, uintptr_t v, char *out, size_t n) {
  if (t->kind != 0) {
    snprintf(out, n, "(a %s)", t->name);
    return out;
  }
  int bits = lab_type_bits(t);
  if (bits <= 32) {
    if (lab_type_signed(t)) {
      int32_t x = (int32_t)(v << (32 - bits)) >> (32 - bits);
      snprintf(out, n, "%d", x);
    } else snprintf(out, n, "%u", (uint32_t)v);
  } else if (bits == 64) {
    if (lab_type_signed(t)) snprintf(out, n, "%lld", *(const long long *)v);
    else snprintf(out, n, "%llu", *(const unsigned long long *)v);
  } else snprintf(out, n, "(a %d-bit value)", bits);
  return out;
}

static _Noreturn void lab_ub(const lab_source *loc, const char *format, ...) {
  char where[80], text[500], all[640];
  va_list args;
  va_start(args, format);
  vsnprintf(text, sizeof text, format, args);
  va_end(args);
  lab_where(loc->file, (int)loc->line, where, sizeof where);
  snprintf(all, sizeof all, "Undefined behaviour%s%s: %s", where[0] ? " at " : "", where, text);
  lab_report(LAB_UB, 0, NULL, NULL, all);
  __builtin_trap();
}

typedef struct {
  lab_source loc;
  const lab_type *type;
} lab_overflow;

static _Noreturn void lab_overflowed(lab_overflow *d, uintptr_t a, const char *op, uintptr_t b) {
  char x[40], y[40];
  lab_ub(&d->loc,
         "signed integer overflow: %s %s %s cannot be represented in type %s. "
         "Signed overflow is not defined to wrap around: check before the operation, "
         "or use a wider or unsigned type.",
         lab_value(d->type, a, x, sizeof x), op, lab_value(d->type, b, y, sizeof y), d->type->name);
}

#define LAB_BOTH(name, params, call)                                                             \
  _Noreturn void __ubsan_handle_##name params { call; }                                          \
  _Noreturn void __ubsan_handle_##name##_abort params { call; }

LAB_BOTH(add_overflow, (lab_overflow *d, uintptr_t a, uintptr_t b), lab_overflowed(d, a, "+", b))
LAB_BOTH(sub_overflow, (lab_overflow *d, uintptr_t a, uintptr_t b), lab_overflowed(d, a, "-", b))
LAB_BOTH(mul_overflow, (lab_overflow *d, uintptr_t a, uintptr_t b), lab_overflowed(d, a, "*", b))

static _Noreturn void lab_negated(lab_overflow *d, uintptr_t a) {
  char x[40];
  lab_ub(&d->loc, "negating %s cannot be represented in type %s (the smallest value has no positive twin).",
         lab_value(d->type, a, x, sizeof x), d->type->name);
}
LAB_BOTH(negate_overflow, (lab_overflow *d, uintptr_t a), lab_negated(d, a))

static _Noreturn void lab_divided(lab_overflow *d, uintptr_t a, uintptr_t b) {
  char x[40], y[40];
  lab_value(d->type, b, y, sizeof y);
  if (!strcmp(y, "0")) lab_ub(&d->loc, "division by zero.");
  lab_ub(&d->loc, "%s / %s cannot be represented in type %s.",
         lab_value(d->type, a, x, sizeof x), y, d->type->name);
}
LAB_BOTH(divrem_overflow, (lab_overflow *d, uintptr_t a, uintptr_t b), lab_divided(d, a, b))

typedef struct {
  lab_source loc;
  const lab_type *lhs;
  const lab_type *rhs;
} lab_shift;

static _Noreturn void lab_shifted(lab_shift *d, uintptr_t a, uintptr_t b) {
  char x[40], y[40];
  lab_value(d->rhs, b, y, sizeof y);
  int bits = lab_type_bits(d->lhs);
  if (y[0] == '-') lab_ub(&d->loc, "shift by a negative number of bits (%s).", y);
  if (strtoull(y, NULL, 10) >= (unsigned long long)bits)
    lab_ub(&d->loc,
           "shift by %s bits, but type %s has only %d bits. A shift count must be smaller than "
           "the width of the (promoted) left operand.",
           y, d->lhs->name, bits);
  lab_value(d->lhs, a, x, sizeof x);
  if (x[0] == '-') lab_ub(&d->loc, "left shift of the negative value %s. Shift unsigned values.", x);
  lab_ub(&d->loc,
         "left shift of %s by %s places cannot be represented in type %s. Shift an unsigned "
         "value (1u << n) when you build bit masks.",
         x, y, d->lhs->name);
}
LAB_BOTH(shift_out_of_bounds, (lab_shift *d, uintptr_t a, uintptr_t b), lab_shifted(d, a, b))

typedef struct {
  lab_source loc;
  const lab_type *array;
  const lab_type *index;
} lab_bounds;

static _Noreturn void lab_out_of_bounds(lab_bounds *d, uintptr_t index) {
  char x[40];
  lab_ub(&d->loc, "index %s is out of bounds for type %s.",
         lab_value(d->index, index, x, sizeof x), d->array->name);
}
LAB_BOTH(out_of_bounds, (lab_bounds *d, uintptr_t index), lab_out_of_bounds(d, index))

typedef struct {
  lab_source loc;
  const lab_type *type;
  uint8_t log_alignment;
  uint8_t check_kind;
} lab_mismatch;

static _Noreturn void lab_mismatched(lab_mismatch *d, uintptr_t pointer) {
  static const char *const kinds[] = {
    "load of",          "store to",          "reference binding to", "member access within",
    "member call on",   "constructor call on", "downcast of",        "downcast of",
    "upcast of",        "cast to virtual base of", "_Nonnull binding to", "dynamic operation on"};
  const char *what = d->check_kind < sizeof kinds / sizeof kinds[0] ? kinds[d->check_kind] : "use of";
  if (!pointer)
    lab_ub(&d->loc, "%s a null pointer of type %s. Check for NULL before you use the pointer.",
           what, d->type->name);
  if (pointer == 0xDDDDDDDDu || pointer == 0xDDDDDDDCu)
    lab_ub(&d->loc,
           "%s address 0xDDDDDDDD of type %s: this pointer was read from freed memory "
           "(the checked heap fills freed blocks with 0xDD). That is a use after free.",
           what, d->type->name);
  if (pointer == 0xCDCDCDCDu || pointer == 0xCDCDCDCCu)
    lab_ub(&d->loc,
           "%s address 0xCDCDCDCD of type %s: this pointer was read from malloc'd memory that "
           "was never set (the checked heap fills new blocks with 0xCD).",
           what, d->type->name);
  uintptr_t align = (uintptr_t)1 << d->log_alignment;
  if (pointer & (align - 1))
    lab_ub(&d->loc, "%s misaligned address 0x%x for type %s, which needs %u-byte alignment.",
           what, (unsigned)pointer, d->type->name, (unsigned)align);
  lab_ub(&d->loc, "%s address 0x%x, which has no room for an object of type %s.", what,
         (unsigned)pointer, d->type->name);
}
LAB_BOTH(type_mismatch_v1, (lab_mismatch *d, uintptr_t pointer), lab_mismatched(d, pointer))

typedef struct {
  lab_source loc;
} lab_only_source;

static _Noreturn void lab_pointer_overflow(lab_only_source *d, uintptr_t base, uintptr_t result) {
  if (!base) lab_ub(&d->loc, "pointer arithmetic on a null pointer.");
  if (!result) lab_ub(&d->loc, "pointer arithmetic on 0x%x gave a null pointer.", (unsigned)base);
  lab_ub(&d->loc, "pointer arithmetic overflowed: 0x%x became 0x%x.", (unsigned)base,
         (unsigned)result);
}
LAB_BOTH(pointer_overflow, (lab_only_source *d, uintptr_t base, uintptr_t result),
         lab_pointer_overflow(d, base, result))

_Noreturn void __ubsan_handle_builtin_unreachable(lab_only_source *d) {
  lab_ub(&d->loc, "the program reached code that was marked as unreachable.");
}
_Noreturn void __ubsan_handle_missing_return(lab_only_source *d) {
  lab_ub(&d->loc, "a function that must return a value reached its end without a return.");
}

typedef struct {
  lab_source loc;
  const lab_type *type;
} lab_typed;

static _Noreturn void lab_invalid_value(lab_typed *d, uintptr_t value) {
  char x[40];
  lab_ub(&d->loc, "load of the value %s, which is not a valid value for type %s.",
         lab_value(d->type, value, x, sizeof x), d->type->name);
}
LAB_BOTH(load_invalid_value, (lab_typed *d, uintptr_t value), lab_invalid_value(d, value))

static _Noreturn void lab_vla(lab_typed *d, uintptr_t bound) {
  char x[40];
  lab_ub(&d->loc, "a variable length array with the size %s: the size must be positive.",
         lab_value(d->type, bound, x, sizeof x));
}
LAB_BOTH(vla_bound_not_positive, (lab_typed *d, uintptr_t bound), lab_vla(d, bound))

typedef struct {
  lab_source loc;
  const lab_type *from;
  const lab_type *to;
} lab_cast;

static _Noreturn void lab_float_cast(lab_cast *d, uintptr_t from) {
  (void)from;
  lab_ub(&d->loc, "a %s value is outside the range of type %s, so the conversion is undefined.",
         d->from->name, d->to->name);
}
LAB_BOTH(float_cast_overflow, (lab_cast *d, uintptr_t from), lab_float_cast(d, from))

typedef struct {
  lab_source loc;
  lab_source attribute;
  int argument;
} lab_nonnull;

static _Noreturn void lab_nonnull_arg(lab_nonnull *d) {
  lab_ub(&d->loc, "a null pointer is passed as argument %d, which is declared to never be null.",
         d->argument);
}
LAB_BOTH(nonnull_arg, (lab_nonnull *d), lab_nonnull_arg(d))

static _Noreturn void lab_nonnull_return(void *data, lab_source *loc) {
  (void)data;
  lab_ub(loc, "a null pointer is returned from a function declared to never return null.");
}
LAB_BOTH(nonnull_return_v1, (void *data, lab_source *loc), lab_nonnull_return(data, loc))

static _Noreturn void lab_invalid_builtin(lab_only_source *d) {
  lab_ub(&d->loc, "zero was passed to a builtin (clz or ctz) that is not defined for zero.");
}
LAB_BOTH(invalid_builtin, (lab_only_source *d), lab_invalid_builtin(d))

static _Noreturn void lab_alignment_assumption(lab_only_source *d, uintptr_t pointer,
                                               uintptr_t alignment, uintptr_t offset) {
  (void)offset;
  lab_ub(&d->loc, "the address 0x%x is not aligned to %u bytes as the code assumes.",
         (unsigned)pointer, (unsigned)alignment);
}
LAB_BOTH(alignment_assumption,
         (lab_only_source *d, uintptr_t pointer, uintptr_t alignment, uintptr_t offset),
         lab_alignment_assumption(d, pointer, alignment, offset))

/* -fstack-protector: a canary sits between a function's arrays and what is above them. */
uintptr_t __stack_chk_guard = 0x5AFE0A0Du;
_Noreturn void __stack_chk_fail(void) {
  lab_die(LAB_MEMORY, 0,
          "Stack buffer overflow: a function wrote past the end of one of its local arrays. "
          "Check the array's size against what is copied into it (a string needs room for its '\\0').");
}

/* ------------------------------------------------------------------ start */

int main(int argc, char **argv) {
  if (argc >= 2 && !strcmp(argv[1], "--list")) {
    for (int i = 0; i < lab_check_count; i++)
      lab_h_list(i, lab_checks[i].label, lab_checks[i].line);
    return 0;
  }
  int index = argc >= 2 ? atoi(argv[1]) : 0;
  if (index < 0 || index >= lab_check_count) {
    lab_h_done(0);
    return 0;
  }
  lab_running = 1;
  lab_checks[index].fn();
  lab_running = 0;
  lab_end_of_check();
  /* What the program printed must reach the harness before it reads the result. */
  fflush(stdout);
  fflush(stderr);
  lab_h_done(lab_failures == 0);
  return 0;
}
