// The C++ half of the check runtime (rt/lab_rt.c has the rest).
//
// new and delete go to the checked heap with their kind, so `delete` on
// memory from `new[]` (or free() on memory from new) is reported, and a
// leaked `new` shows up like a leaked malloc. libc++'s own assertions
// (an index outside a vector, front() on an empty container, a comparator
// that is not a strict weak ordering) end the check with their message.
#include <cstdarg>
#include <cstddef>
#include <cstdio>
#include <new>
#include <__verbose_abort>

extern "C" {
void *lab_rt_alloc(std::size_t size, std::size_t align, int kind, const char *file, int line);
void lab_rt_free(void *p, int kind, const char *file, int line);
__attribute__((import_module("lab"), import_name("fail")))
void lab_h_fail(int kind, const char *message, const char *expected, const char *got, int alloc_id);
}

namespace {
const int kNew = 1;
const int kNewArray = 2;

void *allocate(std::size_t size, std::size_t align, int kind, bool throws) {
  void *p = lab_rt_alloc(size, align, kind, nullptr, 0);
  if (!p && throws) throw std::bad_alloc();
  return p;
}
} // namespace

void *operator new(std::size_t size) { return allocate(size, 16, kNew, true); }
void *operator new[](std::size_t size) { return allocate(size, 16, kNewArray, true); }
void *operator new(std::size_t size, const std::nothrow_t &) noexcept {
  return allocate(size, 16, kNew, false);
}
void *operator new[](std::size_t size, const std::nothrow_t &) noexcept {
  return allocate(size, 16, kNewArray, false);
}
void *operator new(std::size_t size, std::align_val_t align) {
  return allocate(size, static_cast<std::size_t>(align), kNew, true);
}
void *operator new[](std::size_t size, std::align_val_t align) {
  return allocate(size, static_cast<std::size_t>(align), kNewArray, true);
}
void *operator new(std::size_t size, std::align_val_t align, const std::nothrow_t &) noexcept {
  return allocate(size, static_cast<std::size_t>(align), kNew, false);
}
void *operator new[](std::size_t size, std::align_val_t align, const std::nothrow_t &) noexcept {
  return allocate(size, static_cast<std::size_t>(align), kNewArray, false);
}

void operator delete(void *p) noexcept { lab_rt_free(p, kNew, nullptr, 0); }
void operator delete[](void *p) noexcept { lab_rt_free(p, kNewArray, nullptr, 0); }
void operator delete(void *p, std::size_t) noexcept { lab_rt_free(p, kNew, nullptr, 0); }
void operator delete[](void *p, std::size_t) noexcept { lab_rt_free(p, kNewArray, nullptr, 0); }
void operator delete(void *p, const std::nothrow_t &) noexcept { lab_rt_free(p, kNew, nullptr, 0); }
void operator delete[](void *p, const std::nothrow_t &) noexcept {
  lab_rt_free(p, kNewArray, nullptr, 0);
}
void operator delete(void *p, std::align_val_t) noexcept { lab_rt_free(p, kNew, nullptr, 0); }
void operator delete[](void *p, std::align_val_t) noexcept { lab_rt_free(p, kNewArray, nullptr, 0); }
void operator delete(void *p, std::size_t, std::align_val_t) noexcept {
  lab_rt_free(p, kNew, nullptr, 0);
}
void operator delete[](void *p, std::size_t, std::align_val_t) noexcept {
  lab_rt_free(p, kNewArray, nullptr, 0);
}

// libc++ calls this when one of its hardening assertions fails.
_LIBCPP_BEGIN_NAMESPACE_STD
[[noreturn]] void __libcpp_verbose_abort(const char *format, ...) noexcept {
  char text[700];
  va_list args;
  va_start(args, format);
  std::vsnprintf(text, sizeof text, format, args);
  va_end(args);
  lab_h_fail(5, text, nullptr, nullptr, 0);
  __builtin_trap();
}
_LIBCPP_END_NAMESPACE_STD
