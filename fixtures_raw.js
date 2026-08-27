// Captured from the live EES API (https://api.education.gov.uk/statistics/v1)
// on 2026-08-27. Trimmed. Regenerate with the snippet in
// .superpowers/sdd/2026-08-27-pupil-characteristics-web-app/task-5-brief.md Step 1.
window.PC_FIXRAW = {
  senMeta: {
    filters: [
      {
        column: 'hospital_school',
        hint: 'Yes/No',
        id: 'oMxmX',
        label: 'Hospital school flag',
        options: [
          { id: 'bXGat', label: 'No' },
          { id: 'DIqhQ', label: 'Total' },
          { id: 'eWUBu', label: 'Yes' }
        ]
      },
      {
        column: 'phase_type_grouping',
        hint: 'Phase (primary, secondary, special, AP school, independent)',
        id: '9114v',
        label: 'Phase type of school',
        options: [
          { id: '5kugd', label: 'Independent school' },
          { id: '48aFU', label: 'Non-maintained special school' },
          { id: 'mchz9', label: 'State-funded alternative provision' },
          { id: '0ym7T', label: 'State-funded nursery' },
          { id: 'W6ZP2', label: 'State-funded primary' },
          { id: 'EYOxq', label: 'State-funded secondary' },
          { id: 'QBj8w', label: 'State-funded special school' },
          { id: '93yS4', label: 'Total' }
        ]
      },
      {
        column: 'sen_provision',
        hint: 'SEN support or EHC plan',
        id: 'dc30Z',
        label: 'Pupil SEN provision',
        options: [
          { id: '2rs9l', label: 'Education, health and care plan' },
          { id: 'PL4ve', label: 'SEN support / SEN without an EHC plan' },
          { id: 'NCEsD', label: 'Total' }
        ]
      },
      {
        column: 'establishment_type',
        hint: 'For example - academy converter, community school, independent special',
        id: 'OTeCL',
        label: 'School type (detailed)',
        options: [
          { id: 'w7A1b', label: 'Academy 16-19 converter' },
          { id: 'olkdm', label: 'Academy 16-19 sponsor led' },
          { id: '93yP4', label: 'Academy alternative provision converter' },
          { id: 'dhop0', label: 'Academy alternative provision sponsor led' },
          { id: 'OnfAC', label: 'Academy converter' },
          { id: '75FIX', label: 'Academy special converter' },
          { id: 'p4TnS', label: 'Academy special sponsor led' },
          { id: 'ISHIB', label: 'Academy sponsor led' },
          { id: 'iGbr6', label: 'City technology college' },
          { id: 'LiZlW', label: 'Community school' },
          { id: '6gtQr', label: 'Community special school' },
          { id: '0y9oT', label: 'Foundation school' },
          { id: 'HPSpz', label: 'Foundation special school' },
          { id: 'CpHHI', label: 'Free schools' },
          { id: 'YTpSH', label: 'Free schools 16-19' },
          { id: 'qHI7j', label: 'Free schools alternative provision' },
          { id: 'a18xL', label: 'Free schools special' },
          { id: 'BVFp7', label: 'Local authority nursery school' },
          { id: 'zeVPF', label: 'Non-maintained special school' },
          { id: 'kxlxh', label: 'Other independent school' },
          { id: 'u2klo', label: 'Other independent special school' },
          { id: 'XdvTf', label: 'Pupil referral unit' },
          { id: 'Ta42P', label: 'Studio schools' },
          { id: 'cDKt3', label: 'Total' },
          { id: '5koWd', label: 'University technical college' },
          { id: 'tfOvE', label: 'Voluntary aided school' },
          { id: 'f0n9Y', label: 'Voluntary controlled school' }
        ]
      }
    ],
    indicators: [
      { column: 'pupil_count', decimalPlaces: 0, id: 'jgizA', label: 'Headcount of pupils' },
      { column: 'pupil_percent', decimalPlaces: 1, id: 'emJ2u', label: 'Percentage of pupils' }
    ],
    geographicLevels: [
      { code: 'LA', label: 'Local authority' },
      { code: 'NAT', label: 'National' },
      { code: 'PCON', label: 'Parliamentary constituency' },
      { code: 'REG', label: 'Regional' }
    ],
    locations: [
      {
        level: { code: 'LA', label: 'Local authority' },
        options: [
          { code: 'E10000015', id: 'kLDhs', label: 'Hertfordshire', oldCode: '919' }
        ]
      },
      {
        level: { code: 'NAT', label: 'National' },
        options: [
          { code: 'E92000001', id: 'dP0Zw', label: 'England' }
        ]
      }
    ],
    timePeriods: [
      { code: 'AY', label: '2015/16', period: '2015/2016' },
      { code: 'AY', label: '2016/17', period: '2016/2017' },
      { code: 'AY', label: '2017/18', period: '2017/2018' },
      { code: 'AY', label: '2018/19', period: '2018/2019' },
      { code: 'AY', label: '2019/20', period: '2019/2020' },
      { code: 'AY', label: '2020/21', period: '2020/2021' },
      { code: 'AY', label: '2021/22', period: '2021/2022' },
      { code: 'AY', label: '2022/23', period: '2022/2023' },
      { code: 'AY', label: '2023/24', period: '2023/2024' },
      { code: 'AY', label: '2024/25', period: '2024/2025' },
      { code: 'AY', label: '2025/26', period: '2025/2026' }
    ]
  },
  senQuery: {
    paging: { page: 1, pageSize: 10, totalPages: 1, totalResults: 2 },
    results: [
      {
        filters: { '9114v': 'EYOxq', OTeCL: 'cDKt3', dc30Z: '2rs9l', oMxmX: 'DIqhQ' },
        geographicLevel: 'LA',
        locations: { LA: 'kLDhs', NAT: 'dP0Zw', REG: 'u4Co4' },
        timePeriod: { code: 'AY', period: '2025/2026' },
        values: { emJ2u: '3.51088699954' }
      },
      {
        filters: { '9114v': 'EYOxq', OTeCL: 'cDKt3', dc30Z: 'PL4ve', oMxmX: 'DIqhQ' },
        geographicLevel: 'LA',
        locations: { LA: 'kLDhs', NAT: 'dP0Zw', REG: 'u4Co4' },
        timePeriod: { code: 'AY', period: '2025/2026' },
        values: { emJ2u: '13.50994349453' }
      }
    ],
    warnings: []
  }
};
