export function isAdminRole(role) {
  return role === 'admin' || role === 'superadmin';
}

export function canPermanentlyDeleteTeacher(user) {
  return user?.role === 'superadmin';
}
