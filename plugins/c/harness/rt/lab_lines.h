/*
 * Included in front of every C file of a check (clang's -include), so the
 * checked heap (rt/lab_rt.c) knows the line of each malloc and free:
 * "Double free at line 20: the 16-byte block allocated at line 12 was already
 * freed at line 18."
 *
 * Only calls are replaced (these are function-like macros): `free` passed as
 * a function pointer is still the real free.
 */
#ifndef LAB_LINES_H
#define LAB_LINES_H

#include <stdlib.h>
#include <string.h>

void *lab_malloc_at(size_t size, const char *file, int line);
void *lab_calloc_at(size_t count, size_t size, const char *file, int line);
void *lab_realloc_at(void *p, size_t size, const char *file, int line);
void lab_free_at(void *p, const char *file, int line);
char *lab_strdup_at(const char *s, const char *file, int line);

#define malloc(size) lab_malloc_at((size), __FILE__, __LINE__)
#define calloc(count, size) lab_calloc_at((count), (size), __FILE__, __LINE__)
#define realloc(p, size) lab_realloc_at((p), (size), __FILE__, __LINE__)
#define free(p) lab_free_at((p), __FILE__, __LINE__)
#define strdup(s) lab_strdup_at((s), __FILE__, __LINE__)

#endif
