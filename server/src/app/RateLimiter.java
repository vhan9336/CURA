package app;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.HashMap;
import java.util.Map;

/** Per-key sliding window limiter, in memory for one server process. */
final class RateLimiter {
  private final Map<String, Deque<Long>> hits = new HashMap<>();

  synchronized boolean allow(String key, int limit, long windowMillis) {
    long now = System.currentTimeMillis();
    Deque<Long> times = hits.computeIfAbsent(key, ignored -> new ArrayDeque<>());
    while (!times.isEmpty() && now - times.peekFirst() >= windowMillis) {
      times.removeFirst();
    }
    if (times.size() >= limit) {
      return false;
    }
    times.addLast(now);
    return true;
  }
}
