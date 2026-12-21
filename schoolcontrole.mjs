// De actuele registratie en de laatst gebruikte aanmeldmethode zijn verschillende gegevens.
export async function controleerAccount(auth,user,multiFactor) {
  if (!user || auth.currentUser !== user) throw Error('Geen actuele sessie');
  const token = await user.getIdTokenResult();
  await user.reload();
  if (auth.currentUser !== user) throw Error('Sessie gewijzigd');
  const factoren = multiFactor(user).enrolledFactors;
  const gekoppeld = factoren.some(f => f.factorId === 'totp');
  const metCode = (token.signInSecondFactor || token.claims.firebase?.sign_in_second_factor) === 'totp';
  const tekst = gekoppeld
    ? metCode ? 'Je authenticator is gekoppeld. De aanmelding met wachtwoord en authenticatorcode is gelukt.'
              : 'Je authenticator is gekoppeld. Deze sessie is zonder authenticatorcode gestart. Meld af en daarna opnieuw aan om te testen.'
    : metCode ? 'Je code werd bij het aanmelden aanvaard. Firebase toont nu geen gekoppelde authenticator. Scan voorlopig geen nieuwe QR-code.'
              : factoren.length ? 'Er is al een andere tweede stap ingesteld.'
                                : 'Firebase toont geen gekoppelde authenticator. Deze sessie is zonder authenticatorcode gestart.';
  return {tekst,instellen:!factoren.length && !metCode};
}
