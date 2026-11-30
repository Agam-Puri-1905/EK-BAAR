import { getInitials } from '../utils/profile';

interface AvatarProps {
  name: string;
  email?: string;
  size?: 'sm' | 'lg';
}

const SIZES = {
  sm: 'h-10 w-10 text-sm',
  lg: 'h-20 w-20 text-2xl',
};

/** Initials-only avatar. Decorative: the name is always shown or announced next to it. */
export default function Avatar({ name, email = '', size = 'sm' }: AvatarProps) {
  const initials = getInitials(name, email) || '?';
  return (
    <span
      aria-hidden="true"
      data-testid="avatar"
      className={`inline-flex shrink-0 select-none items-center justify-center rounded-full bg-primary font-semibold tracking-wide text-white ring-2 ring-accent/60 ring-offset-2 ring-offset-bg ${SIZES[size]}`}
    >
      {initials}
    </span>
  );
}
