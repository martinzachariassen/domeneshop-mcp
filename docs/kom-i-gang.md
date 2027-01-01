# Kom i gang

Med domeneshop-mcp kan du styre domenene dine hos
[Domeneshop](https://www.domeneshop.no) ved å spørre en AI-assistent. Du
skriver hva du vil, og assistenten finner riktig innstilling og endrer den.

Denne siden gjelder Claude Desktop, som er enklest å komme i gang med. Bruker du
en annen app, se [oppsett for alle apper](clients.md) (på engelsk).

## 1. Lag en API-nøkkel

Logg inn hos Domeneshop, og lag nøkkelen på
[domeneshop.no/admin?view=api](https://www.domeneshop.no/admin?view=api). Du får
to koder: *token* og *secret*. Behandle dem som et passord. Du kan slette dem
samme sted når som helst, og da stopper tilgangen.

## 2. Installer i Claude Desktop

1. Åpne [siste versjon](https://github.com/martinzachariassen/domeneshop-mcp/releases/latest),
   og last ned filen som slutter på `.mcpb`. Du trenger ikke de andre filene.
2. Dobbeltklikk på filen. Skjer det ingenting, gå til **Settings → Desktop app →
   Manage** (ved siden av *Extensions*), og dra filen inn på siden.
3. Lim inn token og secret. Slå på **Read-only mode** hvis du bare vil se, ikke
   endre noe.
4. Installer, start en ny chat og spør: *«Vis domenene mine hos Domeneshop»*.

Bruker du Claude gjennom jobben, kan arbeidsgiveren ha slått av slike utvidelser.

## 3. Prøv deg fram

- «Hvilke av domenene mine må fornyes i år?»
- «Vis alle DNS-oppføringene for example.no»
- «Er e-post satt opp riktig for example.no?»
- «Pek blog.example.no til GitHub-siden min, ditt-navn.github.io»
- «Hvilke navn peker til den gamle serveren, 192.0.2.1?»

*DNS-oppføringer* er innstillingene som forteller resten av internett hvor
nettsiden og e-posten din ligger.

## Er det trygt?

- **Endringene gjelder med en gang.** En feil kan ta ned en nettside eller stoppe
  e-post. De fleste apper viser deg endringen og spør først. La det være slått på,
  og les før du godkjenner.
- **Gjør en kopi før store endringer.** Be assistenten vise alle DNS-oppføringene,
  og ta vare på svaret.
- **Ble noe feil?** Skriv «sett det tilbake slik det var» i samme chat.
  Assistenten får de gamle verdiene når den endrer eller sletter noe.
- **Nøkkelen din sendes bare til Domeneshop.** Det assistenten slår opp, som
  domener og fakturaer, deles med AI-appen, akkurat som resten av chatten.

## Mer hjelp

Resten av dokumentasjonen er på engelsk: [oppskrifter](recipes.md),
[sikkerhet og personvern](how-it-works.md) og [feilsøking](troubleshooting.md).
Du kan gjerne [melde fra om feil](https://github.com/martinzachariassen/domeneshop-mcp/issues/new/choose)
på norsk. Ikke ta med token eller secret.

Dette er et uavhengig prosjekt, ikke laget av Domeneshop.
