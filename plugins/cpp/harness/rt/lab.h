/*
 * What a step's checks file (checks.c or checks.cpp) is written with.
 *
 *   #include "main.c"        // the learner's code, as one file with the checks
 *   #include "lab.h"
 *
 *   CHECK("sum of 1, 2, 3 is 6") {
 *     int a[] = {1, 2, 3};
 *     EXPECT_INT(sum(a, 3), 6);
 *   }
 *
 * Each CHECK is one line in the step's result. It runs in its own fresh
 * program, so a crash, a leak or an endless loop in one never touches the
 * next. A check fails when
 *   - an EXPECT_* fails (the first one is the message, and the check returns);
 *   - the checked heap finds a mistake: a leak, a double free, a write past a
 *     block, a write after free (rt/lab_rt.c);
 *   - undefined behaviour is caught (signed overflow, a null pointer, ...);
 *   - the program crashes, or runs past its time limit.
 *
 * Every EXPECT_* takes an optional last argument: a string literal shown
 * instead of the expression when it fails, written for the learner.
 *
 * C:    EXPECT(cond)  EXPECT_INT  EXPECT_UINT  EXPECT_HEX  EXPECT_CHAR
 *       EXPECT_STR  EXPECT_DBL  EXPECT_PTR  EXPECT_NULL  EXPECT_NOT_NULL
 *       EXPECT_MEM(got, want, bytes)  EXPECT_ALL_FREED()  FAIL("...")
 * C++:  all of those, and EXPECT_EQ(got, want)  EXPECT_THROWS(expr, Type)
 *       EXPECT_NO_THROW(expr)  COMPILES(Type, expression using `it`)
 *
 * About the heap: lab_live_blocks(), lab_live_bytes(), lab_alloc_count(),
 * lab_free_count(), lab_realloc_count(), lab_block_size(p), lab_is_live(p).
 */
#ifndef LAB_H
#define LAB_H

#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef void (*lab_check_fn)(void);
void lab_register(const char *label, lab_check_fn fn, int line);
int lab_failed(void);
void lab_fail(const char *expected, const char *got, const char *message);
void lab_failf(const char *format, ...) __attribute__((format(printf, 1, 2)));
void lab_note(const char *format, ...) __attribute__((format(printf, 1, 2)));

int lab_live_blocks(void);
int lab_live_bytes(void);
int lab_alloc_count(void);
int lab_free_count(void);
int lab_realloc_count(void);
long lab_block_size(const void *p);
int lab_is_live(const void *p);
int lab_is_heap(const void *p);
int lab_blocks_in_check(void);

#ifdef __cplusplus
}
#endif

#define LAB_JOIN2(a, b) a##b
#define LAB_JOIN(a, b) LAB_JOIN2(a, b)

/* The message of a failed expectation: the given text, or the expression. */
static inline const char *lab_text(const char *given, const char *expression) {
  return given && given[0] ? given : expression;
}

static inline int lab_eq_int(long long got, long long want, const char *expr, const char *msg) {
  if (got == want) return 1;
  char e[32], g[32];
  snprintf(e, sizeof e, "%lld", want);
  snprintf(g, sizeof g, "%lld", got);
  lab_fail(e, g, lab_text(msg, expr));
  return 0;
}

static inline int lab_eq_uint(unsigned long long got, unsigned long long want, const char *expr,
                              const char *msg) {
  if (got == want) return 1;
  char e[32], g[32];
  snprintf(e, sizeof e, "%llu", want);
  snprintf(g, sizeof g, "%llu", got);
  lab_fail(e, g, lab_text(msg, expr));
  return 0;
}

static inline int lab_eq_hex(unsigned long long got, unsigned long long want, const char *expr,
                             const char *msg) {
  if (got == want) return 1;
  char e[32], g[32];
  snprintf(e, sizeof e, "0x%llX", want);
  snprintf(g, sizeof g, "0x%llX", got);
  lab_fail(e, g, lab_text(msg, expr));
  return 0;
}

static inline void lab_show_char(int c, char *out, size_t n) {
  if (c == 0) snprintf(out, n, "'\\0'");
  else if (c == '\n') snprintf(out, n, "'\\n'");
  else if (c >= 32 && c < 127) snprintf(out, n, "'%c'", c);
  else snprintf(out, n, "(char %d)", c);
}

static inline int lab_eq_char(int got, int want, const char *expr, const char *msg) {
  if (got == want) return 1;
  char e[16], g[16];
  lab_show_char(want, e, sizeof e);
  lab_show_char(got, g, sizeof g);
  lab_fail(e, g, lab_text(msg, expr));
  return 0;
}

static inline void lab_show_str(const char *s, char *out, size_t n) {
  if (!s) snprintf(out, n, "NULL");
  else snprintf(out, n, "\"%.200s\"%s", s, strlen(s) > 200 ? "..." : "");
}

static inline int lab_eq_str(const char *got, const char *want, const char *expr, const char *msg) {
  if (got && want ? strcmp(got, want) == 0 : got == want) return 1;
  char e[240], g[240];
  lab_show_str(want, e, sizeof e);
  lab_show_str(got, g, sizeof g);
  lab_fail(e, g, lab_text(msg, expr));
  return 0;
}

static inline int lab_eq_dbl(double got, double want, const char *expr, const char *msg) {
  double diff = got - want, scale = want < 0 ? -want : want;
  if (diff < 0) diff = -diff;
  if (diff <= 1e-9 * (scale > 1 ? scale : 1)) return 1;
  char e[40], g[40];
  snprintf(e, sizeof e, "%.10g", want);
  snprintf(g, sizeof g, "%.10g", got);
  lab_fail(e, g, lab_text(msg, expr));
  return 0;
}

static inline int lab_eq_ptr(const void *got, const void *want, const char *expr, const char *msg) {
  if (got == want) return 1;
  char e[24], g[24];
  if (want) snprintf(e, sizeof e, "%p", want);
  else snprintf(e, sizeof e, "NULL");
  if (got) snprintf(g, sizeof g, "%p", got);
  else snprintf(g, sizeof g, "NULL");
  lab_fail(e, g, lab_text(msg, expr));
  return 0;
}

static inline int lab_is_null(const void *got, int want_null, const char *expr, const char *msg) {
  if ((got == NULL) == (want_null != 0)) return 1;
  lab_fail(want_null ? "NULL" : "a pointer that is not NULL", got ? "a pointer" : "NULL",
           lab_text(msg, expr));
  return 0;
}

static inline int lab_eq_mem(const void *got, const void *want, size_t bytes, const char *expr,
                             const char *msg) {
  if (!got) {
    lab_fail("bytes", "NULL", lab_text(msg, expr));
    return 0;
  }
  const unsigned char *g = (const unsigned char *)got, *w = (const unsigned char *)want;
  for (size_t i = 0; i < bytes; i++) {
    if (g[i] == w[i]) continue;
    char e[48], s[48];
    snprintf(e, sizeof e, "byte %zu is 0x%02X", i, w[i]);
    snprintf(s, sizeof s, "byte %zu is 0x%02X", i, g[i]);
    lab_fail(e, s, lab_text(msg, expr));
    return 0;
  }
  return 1;
}

#define EXPECT(cond, ...)                                                                        \
  do {                                                                                           \
    if (!(cond)) {                                                                               \
      lab_fail(NULL, NULL, lab_text("" __VA_ARGS__, "Expected: " #cond));                        \
      return;                                                                                    \
    }                                                                                            \
  } while (0)

#define LAB_EXPECT_(call)                                                                        \
  do {                                                                                           \
    if (!(call)) return;                                                                         \
  } while (0)

#define EXPECT_INT(got, want, ...)                                                               \
  LAB_EXPECT_(lab_eq_int((long long)(got), (long long)(want), #got, "" __VA_ARGS__))
#define EXPECT_UINT(got, want, ...)                                                              \
  LAB_EXPECT_(lab_eq_uint((unsigned long long)(got), (unsigned long long)(want), #got,           \
                          "" __VA_ARGS__))
#define EXPECT_HEX(got, want, ...)                                                               \
  LAB_EXPECT_(lab_eq_hex((unsigned long long)(got), (unsigned long long)(want), #got,            \
                         "" __VA_ARGS__))
#define EXPECT_CHAR(got, want, ...)                                                              \
  LAB_EXPECT_(lab_eq_char((int)(got), (int)(want), #got, "" __VA_ARGS__))
#define EXPECT_STR(got, want, ...)                                                               \
  LAB_EXPECT_(lab_eq_str((got), (want), #got, "" __VA_ARGS__))
#define EXPECT_DBL(got, want, ...)                                                               \
  LAB_EXPECT_(lab_eq_dbl((double)(got), (double)(want), #got, "" __VA_ARGS__))
#define EXPECT_PTR(got, want, ...)                                                               \
  LAB_EXPECT_(lab_eq_ptr((const void *)(got), (const void *)(want), #got, "" __VA_ARGS__))
#define EXPECT_NULL(got, ...)                                                                    \
  LAB_EXPECT_(lab_is_null((const void *)(got), 1, #got, "" __VA_ARGS__))
#define EXPECT_NOT_NULL(got, ...)                                                                \
  LAB_EXPECT_(lab_is_null((const void *)(got), 0, #got, "" __VA_ARGS__))
#define EXPECT_MEM(got, want, bytes, ...)                                                        \
  LAB_EXPECT_(lab_eq_mem((got), (want), (bytes), #got, "" __VA_ARGS__))

/* Everything allocated since the check began has been freed. */
#define EXPECT_ALL_FREED(...)                                                                    \
  do {                                                                                           \
    int lab_left_ = lab_blocks_in_check();                                                       \
    if (lab_left_) {                                                                             \
      char lab_got_[48];                                                                         \
      snprintf(lab_got_, sizeof lab_got_, "%d block%s still allocated", lab_left_,               \
               lab_left_ == 1 ? "" : "s");                                                       \
      lab_fail("every block freed", lab_got_,                                                    \
               lab_text("" __VA_ARGS__, "Everything that was allocated is freed again"));        \
      return;                                                                                    \
    }                                                                                            \
  } while (0)

#define FAIL(...)                                                                                \
  do {                                                                                           \
    lab_failf(__VA_ARGS__);                                                                      \
    return;                                                                                      \
  } while (0)

#ifndef __cplusplus

#define CHECK(label)                                                                             \
  static void LAB_JOIN(lab_check_, __LINE__)(void);                                              \
  __attribute__((constructor)) static void LAB_JOIN(lab_add_, __LINE__)(void) {                  \
    lab_register(label, LAB_JOIN(lab_check_, __LINE__), __LINE__);                               \
  }                                                                                              \
  static void LAB_JOIN(lab_check_, __LINE__)(void)

#else /* C++ */

#include <cxxabi.h>
#include <cstdlib>
#include <exception>
#include <string>
#include <string_view>
#include <type_traits>
#include <typeinfo>
#include <utility>

namespace lab {

/** "std::out_of_range" from a type_info. */
inline std::string type_name(const std::type_info &type) {
  int status = 0;
  char *name = abi::__cxa_demangle(type.name(), nullptr, nullptr, &status);
  std::string out = status == 0 && name ? name : type.name();
  std::free(name);
  const std::string inner = "std::__1::";
  for (std::size_t at; (at = out.find(inner)) != std::string::npos;) out.replace(at, inner.size(), "std::");
  return out;
}

/** Runs a check; an exception that escapes it is the check's failure. */
inline void guarded(void (*body)()) {
  try {
    body();
  } catch (const std::exception &e) {
    lab_failf("Your code threw %s (\"%s\") and nothing caught it.", type_name(typeid(e)).c_str(),
              e.what());
  } catch (...) {
    lab_failf("Your code threw something that is not a std::exception, and nothing caught it.");
  }
}

template <class T>
concept Range = requires(const T &t) {
  t.begin();
  t.end();
};
template <class T>
concept StringLike = std::is_convertible_v<const T &, std::string_view>;
template <class T>
concept OptionalLike = requires(const T &t) {
  t.has_value();
  *t;
};
template <class T>
concept PairLike = requires(const T &t) {
  t.first;
  t.second;
};

template <class T>
std::string show(const T &value);

template <class T>
std::string show_range(const T &range) {
  std::string out = "[";
  int n = 0;
  for (const auto &item : range) {
    if (n) out += ", ";
    if (n++ == 24) {
      out += "...";
      break;
    }
    out += show(item);
  }
  return out + "]";
}

/** A value as text, for "expected ... got ...". */
template <class T>
std::string show(const T &value) {
  if constexpr (std::is_same_v<T, bool>) {
    return value ? "true" : "false";
  } else if constexpr (std::is_same_v<T, char>) {
    char text[16];
    lab_show_char(value, text, sizeof text);
    return text;
  } else if constexpr (std::is_null_pointer_v<T>) {
    return "nullptr";
  } else if constexpr (std::is_floating_point_v<T>) {
    char text[40];
    std::snprintf(text, sizeof text, "%.10g", static_cast<double>(value));
    return text;
  } else if constexpr (std::is_integral_v<T>) {
    return std::to_string(value);
  } else if constexpr (std::is_enum_v<T>) {
    return std::to_string(static_cast<long long>(value));
  } else if constexpr (std::is_pointer_v<T> && !StringLike<T>) {
    if (!value) return "nullptr";
    char text[24];
    std::snprintf(text, sizeof text, "%p", static_cast<const void *>(value));
    return text;
  } else if constexpr (StringLike<T>) {
    if constexpr (std::is_pointer_v<T>)
      if (!value) return "nullptr";
    return '"' + std::string(std::string_view(value)) + '"';
  } else if constexpr (OptionalLike<T>) {
    return value.has_value() ? show(*value) : std::string("nullopt");
  } else if constexpr (PairLike<T>) {
    return "(" + show(value.first) + ", " + show(value.second) + ")";
  } else if constexpr (Range<T>) {
    return show_range(value);
  } else {
    return "(a value)";
  }
}

/** For COMPILES: whether the lambda can be called with a T (its return type only exists when the expression is valid). */
template <class T, class F>
constexpr bool compiles_with(F &&) {
  return std::is_invocable_v<F, T>;
}

template <class A, class B>
bool equal(const A &got, const B &want, const char *expr, const char *msg) {
  if (got == want) return true;
  lab_fail(show(want).c_str(), show(got).c_str(), lab_text(msg, expr));
  return false;
}

} // namespace lab

#define CHECK(label)                                                                             \
  static void LAB_JOIN(lab_body_, __LINE__)();                                                   \
  static void LAB_JOIN(lab_check_, __LINE__)() { lab::guarded(LAB_JOIN(lab_body_, __LINE__)); }  \
  __attribute__((constructor)) static void LAB_JOIN(lab_add_, __LINE__)() {                      \
    lab_register(label, LAB_JOIN(lab_check_, __LINE__), __LINE__);                               \
  }                                                                                              \
  static void LAB_JOIN(lab_body_, __LINE__)()

/*
 * Whether an expression compiles, as a bool: `it` is a value of type T.
 *   EXPECT(COMPILES(const Account&, it.balance()), "balance() must be const.");
 *   EXPECT(!COMPILES(const Account&, it.deposit(1)), "deposit() must not be const.");
 */
#define COMPILES(T, ...) (lab::compiles_with<T>([](auto &&it) -> decltype((void)(__VA_ARGS__)) {}))

#define EXPECT_EQ(got, want, ...) LAB_EXPECT_(lab::equal((got), (want), #got, "" __VA_ARGS__))

#define EXPECT_THROWS(expr, Type, ...)                                                           \
  do {                                                                                           \
    bool lab_threw_ = false;                                                                     \
    try {                                                                                        \
      (void)(expr);                                                                              \
    } catch (const Type &) {                                                                     \
      lab_threw_ = true;                                                                         \
    } catch (const std::exception &lab_other_) {                                                 \
      lab_fail("an exception of type " #Type,                                                    \
               lab::type_name(typeid(lab_other_)).c_str(), lab_text("" __VA_ARGS__, #expr));     \
      return;                                                                                    \
    } catch (...) {                                                                              \
      lab_fail("an exception of type " #Type, "another exception",                               \
               lab_text("" __VA_ARGS__, #expr));                                                 \
      return;                                                                                    \
    }                                                                                            \
    if (!lab_threw_) {                                                                           \
      lab_fail("an exception of type " #Type, "no exception",                                    \
               lab_text("" __VA_ARGS__, #expr));                                                 \
      return;                                                                                    \
    }                                                                                            \
  } while (0)

#define EXPECT_NO_THROW(expr, ...)                                                               \
  do {                                                                                           \
    try {                                                                                        \
      (void)(expr);                                                                              \
    } catch (const std::exception &lab_other_) {                                                 \
      lab_fail("no exception", lab::type_name(typeid(lab_other_)).c_str(),                       \
               lab_text("" __VA_ARGS__, #expr));                                                 \
      return;                                                                                    \
    } catch (...) {                                                                              \
      lab_fail("no exception", "an exception", lab_text("" __VA_ARGS__, #expr));                 \
      return;                                                                                    \
    }                                                                                            \
  } while (0)

#endif /* C++ */

#endif /* LAB_H */
