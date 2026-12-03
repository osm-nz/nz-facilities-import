/* eslint-disable dot-notation */
import { createReadStream, createWriteStream, promises as fs } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import * as csv from 'fast-csv';
import type { Feature, Geometry } from 'geojson';
import { wktToGeoJson } from '@osm-conflation-engine/cli';
import { PROCESSED_FILE, SOURCE_FILE } from './download.js';

export type Tags = Record<string, string>;

export const ALL_TAGS = [
  'amenity',
  'healthcare',
  'healthcare:speciality',
  'social_facility',
  'social_facility:for',
  'operator:type',
  'grades',
  'MOE:years',
  'school:special_needs',
  'special_needs:emotional_behavioural_disorder',
  'beds',
  'capacity',
  'ref',
  'MOE:id',
  'ref:linz:facility_id',
  'name',

  'check_date',
];

export const TYPES = {
  //
  // Hospitals
  //
  'Aged Care facilities': {
    amenity: 'social_facility',
    social_facility: 'group_home',
    'social_facility:for': 'senior',
  },
  'Alcohol & Drug': {
    healthcare: 'rehabilitation',
    'healthcare:counselling': 'addiction',
  },
  'Community Health Centre': {
    amenity: 'doctors',
    healthcare: 'doctor',
    'healthcare:speciality': 'general',
  },
  'Community Midwife': {
    healthcare: 'midwife',
  },
  'DHB Hospital': {
    amenity: 'hospital',
    healthcare: 'hospital',
    'operator:type': 'government',
  },
  'DHB Hospital Unit': {
    amenity: 'hospital',
    healthcare: 'hospital',
    'operator:type': 'government',
  },
  'DHB Mental Health Unit': {
    amenity: 'hospital',
    healthcare: 'hospital',
    'healthcare:speciality': 'psychiatry',
    'operator:type': 'government',
  },
  'DHB non Hospital Service': {
    amenity: 'clinic',
    healthcare: 'clinic',
    'operator:type': 'government',
  },
  Hospices: {
    healthcare: 'hospice',
  },
  Maternity: {
    amenity: 'hospital',
    healthcare: 'hospital',
    'healthcare:speciality': 'maternity',
  },
  'NGO Hospital': {
    amenity: 'hospital',
    healthcare: 'hospital',
    'operator:type': 'ngo',
  },
  'Non Hospital Mental health': {
    amenity: 'clinic',
    healthcare: 'clinic',
    'healthcare:speciality': 'psychiatry',
  },
  'Private Hospital': {
    amenity: 'hospital',
    healthcare: 'hospital',
    'operator:type': 'private',
  },
  'Private Hospital ': {
    amenity: 'hospital',
    healthcare: 'hospital',
    'operator:type': 'private',
  },
  'Rehabilitation Services': {
    healthcare: 'rehabilitation',
  },
  'Residential Support / Housing / Respite care facilities': {
    amenity: 'social_facility',
    social_facility: 'group_home',
    'social_facility:for': 'senior',
  },

  //
  // Schools
  //
  'Activity Centre': {
    amenity: 'school',
    grades: '9-13',
    'school:special_needs': 'only',
    'special_needs:emotional_behavioural_disorder': 'yes',
  },
  Composite: {
    amenity: 'school',
    grades: '0-13',
  },
  'Composite (Year 1-10)': {
    amenity: 'school',
    grades: '0-10',
  },
  Contributing: {
    amenity: 'school',
    grades: '0-6',
  },
  'Correspondence School': {
    amenity: 'school',
  },
  'Full Primary': {
    amenity: 'school',
    grades: '0-8',
  },
  Intermediate: {
    amenity: 'school',
    grades: '7-8',
  },
  'Restricted Composite (Year 7-10)': {
    amenity: 'school',
    grades: '7-10',
  },
  'Secondary (Year 11-15)': {
    amenity: 'school',
    grades: '11-13',
  },
  'Secondary (Year 7-10)': {
    amenity: 'school',
    grades: '7-10',
  },
  'Secondary (Year 7-15)': {
    amenity: 'school',
    grades: '7-13',
  },
  'Secondary (Year 9-15)': {
    amenity: 'school',
    grades: '9-13',
  },
  'Specialist School': {
    amenity: 'school',
    'school:special_needs': 'only',
  },
  'Teen Parent Unit': {
    amenity: 'school',
    designation: 'Teen Parent Unit',
    'school:special_needs': 'only',
    'special_needs:pregnant': 'yes',
    'healthcare:counselling': 'antenatal',
  },
} satisfies Record<string, Tags>;
export type UseType = keyof typeof TYPES;

export interface RawRow {
  WKT?: string;

  facility_id: string;
  source_facility_id: string;
  name: string;
  source_name: string;
  use: 'Hospital' | 'School';
  use_type: UseType;
  use_subtype: '';
  estimated_occupancy: `${number}` | '';
  /** YYYY/MM/DD */
  last_modified: string;
}

export type ParsedRow = Feature<Geometry, Tags>;

function processRow(row: RawRow): ParsedRow | undefined {
  if (!row.WKT) {
    console.warn('no geometry', row.facility_id);
    return undefined;
  }

  const geometry = wktToGeoJson(row.WKT, { shouldSimplify: true });

  if (!geometry) {
    console.warn('Skipping feature with invalid geometry', row.facility_id);
    return undefined;
  }

  if (!(row.use_type in TYPES)) {
    console.warn('Skipping feature with unknown use_type', row.use_type);
    return undefined;
  }

  const tags: Tags = {
    ...TYPES[row.use_type],
    'ref:linz:facility_id': row.facility_id,
    name: row.name || row.source_name,
  };

  if (row.use === 'School') {
    tags['MOE:id'] = row.source_facility_id;
  } else if (row.use === 'Hospital') {
    tags['ref'] = row.source_facility_id;
  } else {
    console.error(`Skipping unexpected use ${row.use}`);
    return undefined;
  }

  const PAX_KEY = tags['amenity'] === 'hospital' ? 'beds' : 'capacity';
  if (row.estimated_occupancy) tags[PAX_KEY] = row.estimated_occupancy;

  // keep in sync
  if (tags['grades']) tags['MOE:years'] = tags['grades'];

  return {
    type: 'Feature',
    id: row.facility_id,
    geometry,
    properties: tags,
  };
}

export async function preprocess() {
  console.time('preprocess');
  await fs.rm(PROCESSED_FILE, { force: true, recursive: true });

  let i = 0;
  await pipeline(
    createReadStream(SOURCE_FILE),

    csv.parse({ headers: true }),

    async function* processRows(rows) {
      for await (const row of rows) {
        const parsed = processRow(row);
        if (!parsed) continue;

        yield JSON.stringify(parsed);
        yield '\n';

        if (!(++i % 50)) process.stdout.write('.');
      }
    },

    createWriteStream(PROCESSED_FILE),
  );

  console.timeEnd('preprocess');
}
