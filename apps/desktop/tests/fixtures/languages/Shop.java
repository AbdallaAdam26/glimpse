package shop;

import java.util.Map;

public class Shop {
  private final Map<String, Session> sessions;

  Shop(Map<String, Session> sessions) { this.sessions = sessions; }

  /** Says whether a visit is still {@code open}. More here.
   * @param key the key */
  public boolean valid(String key, long now) {
    Session session = sessions.get(key);
    if (session == null) {
      return false;
    }
    return session.expiresAt > now;
  }

  List<String> remind(List<User> users) {
    List<String> sent = new ArrayList<>();
    for (User user : users) {
      if (user.email() == null) continue;
      try {
        mailer.send(user.email());
        sent.add(user.id());
      } catch (MailException e) {
        log.error("no", e);
      }
    }
    return sent;
  }

  int price(List<Item> items, Coupon coupon) {
    if (items.isEmpty()) return 0;
    if (coupon == null) return total(items);
    if (coupon.expired()) throw new IllegalStateException("This coupon has run out");
    return total(items) - coupon.amount();
  }

  int total(List<Item> items) { return items.stream().mapToInt(Item::price).sum(); }

  String label(State state) {
    switch (state) {
      case PAID -> { ring(); return "Paid"; }
      case DRAFT, OPEN -> touch();
      default -> throw new IllegalArgumentException("no " + state);
    }
    for (int i = 0; i < 3; i++) { ring(); }
    return state.equals(OLD) ? "a" : "b";
  }
}
