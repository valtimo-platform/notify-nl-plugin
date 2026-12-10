# NotifyNL als externe plugin

Verstuurt e-mail met een e-mailsjabloon uit NotifyNL. Sms en brieven verstuur je met de bestaande plugin. Deze externe plugin staat naast de bestaande plugin; aan de bestaande plugin
verandert niets.

## Instellen

Upload de plugin onder **Externe plugins** en maak een pluginconfiguratie aan.

| Instelling | Wat het doet |
|---|---|
| **NotifyNL-API-URL** | Het adres van NotifyNL. |
| **API-sleutel** | De API-sleutel van je service in NotifyNL. |
| **Standaardsjabloon-ID** | Het NotifyNL-sjabloon voor mail die zonder sjabloon wordt verstuurd, zoals mail die je proces zelf opmaakt. Het sjabloon gebruikt ((subject)) als onderwerp en ((body)) als inhoud. |

## Gebruiken met de plugin Mail

Koppel in de pluginconfiguratie van **Mail** het contract **Mail** aan je NotifyNL-configuratie.
Processen en bouwblokken koppel je daarna aan Mail. Vul **Standaardsjabloon-ID** in als je de actie **Mail versturen** gebruikt.

## Wat kan wel en niet

Wel:

- Een NotifyNL-e-mailsjabloon versturen, met eigen waarden.
- Een e-mail in platte tekst versturen die je proces zelf opmaakt.

Niet:

- E-mail met opmaak: alleen platte tekst.
- Meer dan één ontvanger, CC of BCC.
- Een eigen afzender, antwoordadres of onderwerp bij een sjabloon.
- Bijlagen.
