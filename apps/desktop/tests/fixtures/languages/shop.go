package shop

import "errors"

// Session is one signed-in visit.
type Session struct {
	UserID    string
	ExpiresAt int64
}

func Valid(key string, sessions map[string]*Session, now int64) bool {
	session, ok := sessions[key]
	if !ok {
		return false
	}
	return session.ExpiresAt > now
}

func Price(items []Item, coupon *Coupon) (int, error) {
	if len(items) == 0 {
		return 0, nil
	}
	if coupon == nil {
		return total(items), nil
	}
	if coupon.Expired {
		return 0, errors.New("this coupon has run out")
	}
	return total(items) - coupon.Amount, nil
}

func (m *Mailer) Remind(users []User) []string {
	var sent []string
	for _, user := range users {
		if user.Email == "" {
			continue
		}
		if err := m.Send(user.Email); err != nil {
			log.Println(err)
			continue
		}
		sent = append(sent, user.ID)
	}
	return sent
}

func total(items []Item) int {
	sum := 0
	for _, item := range items {
		sum += item.Price
	}
	return sum
}

func (s *Store) Save(order Order) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	switch order.State {
	case Paid, Shipped:
		return errors.New("too late to change")
	case Draft:
		s.touch(order)
	default:
		s.log(order)
	}
	return s.db.Put(order.ID, order)
}
