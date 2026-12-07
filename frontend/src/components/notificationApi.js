export async function request(body, test = false) {
  const response = await fetch(`/api/notifications${test ? '/test' : ''}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {});
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Benachrichtigungen konnten nicht geladen werden.');
  return data;
}
