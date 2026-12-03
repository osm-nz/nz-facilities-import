/* eslint-disable dot-notation */
import {
  type Config,
  type TagDiff,
  type Vec2,
  conflateTags,
  mergeTags,
  run,
} from '@osm-conflation-engine/cli';
import type { Geometry } from 'geojson';
import { ALL_TAGS, type Tags, preprocess } from './util/preprocess.js';
import { PROCESSED_FILE, downloadExport } from './util/download.js';

const config: Config = {
  $schema:
    'https://unpkg.com/@osm-conflation-engine/cli/dist/config.schema.json',
  metadata: {
    region: 'NZ',
    name: 'NZ Facilities',
    description: 'Schools and Hospitals in New Zealand, sourced from LINZ',
    wiki_page: 'https://osm.wiki/LINZ',
    license_waiver_url: 'https://osm.wiki/LINZ#Data_License',
  },
  source_data: {
    type: 'file',
    file: PROCESSED_FILE,
  },
  osm_data: {
    source: {
      type: 'pbf',
      pbf_filter: [
        [
          'amenity~social_facility',
          'healthcare',
          'amenity~doctors',
          'amenity~hospital',
          'amenity~clinic',
          'amenity~school',
          'ref:linz:facility_id',
        ].join(','),
      ],
      pbf_url:
        'https://osm-internal.download.geofabrik.de/australia-oceania/new-zealand-latest-internal.osm.pbf',
    },
    tags_to_keep: ALL_TAGS,
  },
  merge: {
    osm_key: 'ref:linz:facility_id',
    dataset_column: 'ref:linz:facility_id',
  },
};

function tagConflation(source: Tags, osm: Tags): TagDiff {
  const tagDiff = conflateTags(source, osm, {
    acceptExtraValuesInSemi: true,
    keysToRespect: ['name'],
    respectNotTags: true,
  });

  if (tagDiff['grades'] && osm['grades']) {
    const [newMin, newMax] = tagDiff['grades'].split('-').map(Number) as Vec2;
    const [oldMin, oldMax] = osm['grades'].split('-').map(Number) as Vec2;

    // 1 and 0 are effectively the same for min
    // 13,14, and 15 are effectively the same for max
    const isMinSame = newMin === oldMin || (newMin <= 1 && oldMin <= 1);
    const isMaxSame = newMax === oldMax || (newMax >= 13 && oldMax >= 13);

    if (isMinSame && isMaxSame) {
      delete tagDiff['grades'];
      delete tagDiff['MOE:years'];
    }
  }

  return tagDiff;
}

await downloadExport();
await preprocess();
await run<Geometry, Tags>(
  config,
  {
    // this is not really used, it's a low-volume import; mappers
    // can manually fix each case. Therefore, set the value to the
    // secondary foreign key (which is a hash of the geometry).
    getLocalKeyForOsm: (osm) => osm.tags?.['ref:linz:topo50_id'] || '',
    getLocalKeyForSource: (row) => row.properties['ref:linz:topo50_id'] || '',

    create({ source }) {
      return {
        selection: undefined, // ignore suggestions (it's a low-volume import; mappers can manually fix each case)
        diff: { tags: source.properties, geometry: source.geometry },
        group: source.properties['amenity'],
      };
    },

    mergeOneToOne({ osm, source }) {
      return {
        diff: {
          tags: tagConflation(source.properties, osm.tags),
          geometry: undefined, // TODO:
        },
        group: source.properties['amenity'],
      };
    },

    // mergeOneToMany and mergeManytoMany do not exist - should be impossible

    mergeManyToOne({ osm, source }) {
      const merged = mergeTags(...source.map((s) => s.properties));
      return {
        diff: {
          tags: tagConflation(merged, osm.tags),
          geometry: undefined, // TODO: how to merge geometry? - generic helper from the geometry plugin?
        },
        group: merged['amenity'],
      };
    },

    getChangesetTags() {
      return {
        changesetTags: {
          attribution: 'https://wiki.openstreetmap.org/wiki/Contributors#LINZ',
          created_by: 'LINZ Data Import 2.0.0',
          locale: 'en-NZ',
          source: 'https://wiki.osm.org/LINZ',
          comment: 'Import schools and hospitals from LINZ',
        },
      };
    },

    isImportUser(username) {
      return username.endsWith('_import') || username.endsWith('_linz');
    },
  },
  { use_cache: true },
);
