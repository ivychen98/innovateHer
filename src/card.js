export function blankCard(language) {
  return { name: '', place: [], placeOther: '', speech: [], speechOther: '', gender: '', email: '', topics: [], otherTopic: '', bio: '', availability: '', lang: language }
}
export function validateCard(card) {
  const errors = []
  for (const field of ['name', 'place', 'speech', 'gender', 'email']) {
    const value = card[field]
    if (Array.isArray(value) ? !value.length : !value?.trim()) errors.push(field)
  }
  if ([...card.name.trim()].length > 30) errors.push('nameLength')
  if (card.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(card.email.trim())) errors.push('emailFormat')
  if ([...card.bio].length > 200) errors.push('bioLength')
  return errors
}
