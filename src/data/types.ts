/** Raw format of the teaching-team snapshot `DATA/tempanomaly_4x4grid_v2.json`. */
export interface YearValue {
  year: number;
  value: number | 'NA';
}

export interface TempAnomalyArea {
  lat: number;
  lon: number;
  data: YearValue[];
}

export interface TempAnomalyData {
  tempanomalies: TempAnomalyArea[];
}
