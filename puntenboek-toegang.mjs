export function magPuntenboek(user) {
  return user?.emailVerified === true && String(user.email || '').trim().toLowerCase() === 'isabel.rockele@bsdelinde.net';
}
