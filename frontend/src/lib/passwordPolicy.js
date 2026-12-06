export const passwordMinLength = 8;

export function newPasswordError(password) {
  if ([...password].length < passwordMinLength) {
    return `Password minimal ${passwordMinLength} karakter.`;
  }
  if (new TextEncoder().encode(password).length > 1024) {
    return 'Gunakan password yang lebih pendek.';
  }
  return '';
}
