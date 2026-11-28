[![News image 28 Nov 2026](https://make.fun/badge/news-image-20261128.svg)](https://make.fun/bounty/news-image-20261128)
[![Rank](https://make.fun/badge/news-image-20261128/Jeytm/news-image-20261128/rank.svg)](https://make.fun/bounty/news-image-20261128)
[![Reward](https://make.fun/badge/news-image-20261128/Jeytm/news-image-20261128/reward.svg)](https://make.fun/bounty/news-image-20261128)

# The World in One Day — Saturday, 28 November 2026

A newspaper front page that sums up the world's news of Saturday, 28 November 2026, in one picture. Entry for the [make.fun bounty](https://make.fun/bounty/news-image-20261128).

## The day in one page

- **Lead — Afghanistan:** a blast beside a middle school in Asadabad, Kunar, kills 7 pupils; about 100 hurt.
- **Taiwan** votes in local elections — and on nuclear power — as China flies 33 warplanes nearby.
- **Australia:** Labor loses Victoria after 12 years; Jess Wilson set to become the state's first elected woman premier.
- **Myanmar:** an air strike on a school kills at least 30.
- **Ukraine:** Russia claims 1,246 drones downed overnight; Kyiv offers a Black Sea ceasefire.
- **Saudi Arabia:** a Houthi cruise missile aimed at Riyadh is shot down.
- **Gaza:** Israel admits the strike that killed two Médecins Sans Frontières staff.
- **Kenya:** cult leader Paul Mackenzie guilty over the deaths of 123 followers.
- **Gulf of Oman:** US forces disable the ship Pacific Archer in the Iran blockade.
- **Also today:** Spain votes on Sunday with the right ahead; Germany passes a EUR 556bn budget; markets rebound (S&P 500 +1.6%); Russell on pole in Qatar; Brentford 4–0 Man Utd.

Sources: AP, Reuters — 28 November 2026. Every fact was checked against at least two reports.

## How it works

`main.ts` (Node 22, standard library only) draws the whole front page from scratch — a 5×7 bitmap font, shapes, gradients and smooth value-noise print texture — and encodes it as a 1024×1024 PNG with its own PNG writer. No image assets, no network, no fonts on disk. The run is deterministic: two runs write byte-identical output.

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
# entry.png: 393,629 bytes, 1024x1024 pixels
```

## License

MIT — see [LICENSE](LICENSE).
