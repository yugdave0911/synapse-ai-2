// src/components/UserAvatar.jsx — renders the patient's chosen avatar:
// a photo, a robot, or their initials. Reactive to lib/avatar changes.
import { useAvatar } from '../lib/avatar';
import CoachAvatar from './CoachAvatar';

export default function UserAvatar({ size = 40, initials = 'U' }) {
  const av = useAvatar();
  if (av && av.startsWith('robot:')) {
    return <span className="ua-robot"><CoachAvatar coachId={av.slice(6)} size={size} /></span>;
  }
  if (av) {
    return <img className="ua-photo" src={av} alt="" width={size} height={size} />;
  }
  return <span className="ua-initials">{initials}</span>;
}
