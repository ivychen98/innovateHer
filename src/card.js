export function blankCard(language) {
  return { name: '', place: '', speech: '', gender: '', email: '', topics: [], bio: '', availability: '', lang: language }
}
export function validateCard(card) {
  const errors = []
  for (const field of ['name', 'place', 'speech', 'gender', 'email']) {
    if (!card[field]?.trim()) errors.push(field)
  }
  if ([...card.name.trim()].length > 30) errors.push('nameLength')
  if (card.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(card.email.trim())) errors.push('emailFormat')
  if ([...card.bio].length > 200) errors.push('bioLength')
  return errors
}
