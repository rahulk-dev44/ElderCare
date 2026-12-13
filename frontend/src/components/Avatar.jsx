// Resize an uploaded image to a small square JPEG data URL (256px) so it
// stays light enough to store as users.avatar_url. Used by the profile
// popup and the manager's edit-staff popup.
export function fileToAvatarDataUrl(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.width, img.height);
      const canvas = document.createElement('canvas');
      canvas.width = 256;
      canvas.height = 256;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, 256, 256);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that image')); };
    img.src = url;
  });
}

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
  const initials = (name.trim() || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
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
