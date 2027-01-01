#include "shop.h"

/* Says whether a visit is still open. */
bool session_valid(const char *key, cache_t *cache, time_t now) {
  session_t *session = cache_get(cache, key);
  if (!session) return false;
  return session->expires_at > now;
}

int remind(struct user *users, int count) {
  int sent = 0;
  for (int i = 0; i < count; i++) {
    if (users[i].email == NULL) continue;
    if (send_mail(users[i].email) != 0) goto fail;
    sent++;
  }
#ifdef DEBUG
  printf("%d\n", sent);
#endif
  return sent;
fail:
  close_mail();
  return -1;
}
