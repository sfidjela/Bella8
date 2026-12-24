# Film og animasjon

Fem filmer i stående format (1080 × 1920):

| Fil | Side | Lengde | Laget med |
|---|---|---|---|
| `varm-1900-matpakker.mp4` | varm | 28 s | Kling og tegnede bilder |
| `varm-holder-av-plassen.mp4` | varm | 23 s | Kling og tegnede bilder |
| `frekk-hvem-sendte-den.mp4` | frekk | 18 s | Kling og tegnede bilder |
| `frekk-si-det-med-en-hamster.mp4` | frekk | 19 s | tegnede bilder |
| `frekk-ikke-bytt-om.mp4` | frekk | 18 s | tegnede bilder |

Filmene og råfilene er for store for git. De ligger i prosjektfilene, under `sosiale-medier/film` og `sosiale-medier/film/raafiler`.

Slik lages de på nytt, fra mappen `heklahamster`:

```
node film/kilde/tegn.mjs /tmp/bilder
bash film/kilde/klipp.sh /tmp/bilder <raafiler> <mappe til ferdige filmer>
```

Vil du bare lage én, legger du til `varm`, `plass`, `hvem`, `si` eller `bytt` til slutt.

- Klippene, stemmene, musikken og lydene er laget med KI (Kling 3.0 Pro og ElevenLabs). Merk innlegget som KI-laget når det legges ut.
- Hamsterne finnes ikke ennå, så filmene er merket «Illustrasjon» og «Fantomtegninger». Bytt til ekte opptak når de første er heklet.
- «Holder av plassen» sier hva vi vil, ikke hva vi gjør: ingen er ansatt ennå. Ta den ned eller lag en ny når den første er ansatt.
- «Ikke bytt om» og «1900 matpakker» nevner 14. februar og fristen mandag 1. februar 2027. De må tas ned etter fristen.
