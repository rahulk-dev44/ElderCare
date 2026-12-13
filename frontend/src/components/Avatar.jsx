// Stock preset photos (frontend/public/avatars/). The first four are also
// the seeded defaults for the existing users (backend migration 002).
export const STOCK_AVATARS = [1, 2, 3, 4, 5, 6].map((n) => `/avatars/avatar-${n}.jpg`);

// A user's profile picture: the photo (user.avatar_url) when set,
// otherwise a circle with their initials. Used in the sidebar, top bar,
// profile popup and the manager's staff list.
export default function Avatar({ user, size = 38 }) {
  const name = user?.name || '?';
  if (user?.avatar_url) {
    return (
      <img
        src={user.avatar_url}
        alt=""
        width={size}
        height={size}
        className="avatar-img"
        style={{ width: size, height: size }}
      />
    );
  }
  const initials = name.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <span
      className="avatar"
      style={{ width: size, height: size, fontSize: Math.max(11, size * 0.38) }}
      aria-hidden="true"
    >
      {initials}
    </span>
  );
}
