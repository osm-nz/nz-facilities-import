This repo contains the code used to import "[NZ Facilies](https://github.com/linz/nz-facilities)" (i.e. schools and hospitals) from LINZ into OpenStreetMap.

The OSM tag [`ref:linz:facility_id`](https://osm.wiki/Key:ref:linz:facility_id) is used to quickly match the two datasets.

See [LINZ's own docs here](https://nz-facilities.readthedocs.io/en/latest/introduction.html)

It uses the [osm-conflation-engine](https://github.com/osm-nz/osm-conflation-engine), which means that the conflation process runs automatically each month.
You can see the results [👉on the website👈](https://osm-nz.github.io/osm-conflation-engine/#/project/ref:linz:facility_id)

To run this script:

1. Create a file called `.env` which should contain `LINZ_API_KEY=XXXXXX`, where `XXXXXX` is the token from koordinates.
2. Run `npm start`.
