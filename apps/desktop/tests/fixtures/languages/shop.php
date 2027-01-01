<html><?php
namespace Shop;

class Mailer {
  /** Emails every user. */
  public function remind(array $users): array {
    $sent = [];
    foreach ($users as $user) {
      if (empty($user->email)) {
        continue;
      }
      try {
        $this->send($user->email);
        $sent[] = $user->id;
      } catch (\Exception $error) {
        $this->log->error($error);
      }
    }
    return $sent;
  }

  private function send(string $email): void { mail($email, 'Hi'); }
}

function valid(string $key, array $sessions, int $now): bool {
  $session = $sessionStore[$key] ?? null;
  if (!$session) {
    return false;
  }
  return $session->expiresAt > $now;
}

function price(array $items, ?Coupon $coupon): int {
  if (!$items) return 0;
  if ($coupon === null) { return total($items); }
  if ($coupon->expired) throw new \Exception('This coupon has run out');
  return total($items) - $coupon->amount;
}

function label($state) {
  if ($state == 1): $a = 2; elseif ($state > 4): ring(); else: touch($state); endif;
  switch ($state) { case 1: case 2: ring(); case 3: touch(1); break; default: return null; }
  echo "hi $state";
  return $state;
}
?></html>
