// Curated sample timetable. Numbers and routes are modelled on real services,
// but timings are approximate and must not be used for actual travel.
// Each stop is [stationCode, arrival, departure]; day rollovers are computed automatically.
// Routes not covered here get extra trains generated on first search (see trainService).

const DAILY = 'DAILY';

export const curatedTrains = [
  {
    number: '12951', name: 'MUMBAI RAJDHANI', type: 'RAJDHANI', runsOn: DAILY,
    stops: [['MMCT', null, '17:00'], ['BVI', '17:22', '17:24'], ['ST', '19:43', '19:48'], ['BRC', '20:52', '21:00'], ['RTM', '00:30', '00:35'], ['KOTA', '04:15', '04:25'], ['NDLS', '08:32', null]],
  },
  {
    number: '12952', name: 'MUMBAI RAJDHANI', type: 'RAJDHANI', runsOn: DAILY,
    stops: [['NDLS', null, '16:55'], ['KOTA', '21:35', '21:45'], ['RTM', '01:25', '01:30'], ['BRC', '04:40', '04:50'], ['ST', '06:05', '06:10'], ['BVI', '08:04', '08:06'], ['MMCT', '08:35', null]],
  },
  {
    number: '12909', name: 'BDTS NZM GARIB RATH', type: 'GARIB_RATH', runsOn: ['TUE', 'THU', 'SAT'], classes: ['3A'],
    stops: [['BDTS', null, '17:25'], ['BVI', '17:50', '17:53'], ['ST', '20:13', '20:18'], ['BRC', '21:52', '22:00'], ['RTM', '01:35', '01:40'], ['KOTA', '05:05', '05:15'], ['NZM', '10:20', null]],
  },
  {
    number: '12910', name: 'NZM BDTS GARIB RATH', type: 'GARIB_RATH', runsOn: ['MON', 'WED', 'FRI'], classes: ['3A'],
    stops: [['NZM', null, '15:35'], ['KOTA', '20:55', '21:05'], ['RTM', '00:40', '00:45'], ['BRC', '04:22', '04:30'], ['ST', '06:05', '06:10'], ['BVI', '08:28', '08:30'], ['BDTS', '09:05', null]],
  },
  {
    number: '12301', name: 'HOWRAH RAJDHANI', type: 'RAJDHANI', runsOn: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
    stops: [['HWH', null, '16:50'], ['ASN', '19:05', '19:07'], ['DHN', '20:17', '20:22'], ['GAYA', '22:44', '22:47'], ['DDU', '01:25', '01:35'], ['PRYJ', '03:35', '03:37'], ['CNB', '05:35', '05:40'], ['NDLS', '10:05', null]],
  },
  {
    number: '12302', name: 'HOWRAH RAJDHANI', type: 'RAJDHANI', runsOn: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
    stops: [['NDLS', null, '16:55'], ['CNB', '21:40', '21:45'], ['PRYJ', '23:40', '23:42'], ['DDU', '01:40', '01:50'], ['GAYA', '03:57', '04:00'], ['DHN', '06:07', '06:12'], ['ASN', '07:15', '07:17'], ['HWH', '09:55', null]],
  },
  {
    number: '12309', name: 'PATNA RAJDHANI', type: 'RAJDHANI', runsOn: DAILY,
    stops: [['PNBE', null, '19:10'], ['DDU', '22:40', '22:50'], ['PRYJ', '00:55', '00:57'], ['CNB', '03:05', '03:10'], ['NDLS', '07:40', null]],
  },
  {
    number: '12310', name: 'PATNA RAJDHANI', type: 'RAJDHANI', runsOn: DAILY,
    stops: [['NDLS', null, '16:50'], ['CNB', '21:30', '21:35'], ['PRYJ', '23:45', '23:47'], ['DDU', '02:00', '02:10'], ['PNBE', '06:15', null]],
  },
  {
    number: '12002', name: 'NDLS RKMP SHATABDI', type: 'SHATABDI', runsOn: DAILY,
    stops: [['NDLS', null, '06:00'], ['MTJ', '07:19', '07:21'], ['AGC', '07:50', '07:55'], ['GWL', '09:28', '09:30'], ['VGLJ', '10:40', '10:48'], ['BPL', '13:47', '13:52'], ['RKMP', '14:20', null]],
  },
  {
    number: '12001', name: 'RKMP NDLS SHATABDI', type: 'SHATABDI', runsOn: DAILY,
    stops: [['RKMP', null, '15:15'], ['BPL', '15:40', '15:45'], ['VGLJ', '18:40', '18:48'], ['GWL', '19:55', '19:58'], ['AGC', '21:28', '21:33'], ['MTJ', '22:03', '22:05'], ['NDLS', '23:40', null]],
  },
  {
    number: '22436', name: 'NDLS BSB VANDE BHARAT', type: 'VANDE_BHARAT', runsOn: ['TUE', 'WED', 'FRI', 'SAT', 'SUN'],
    stops: [['NDLS', null, '06:00'], ['CNB', '10:08', '10:10'], ['PRYJ', '12:08', '12:10'], ['BSB', '14:00', null]],
  },
  {
    number: '22435', name: 'BSB NDLS VANDE BHARAT', type: 'VANDE_BHARAT', runsOn: ['TUE', 'WED', 'FRI', 'SAT', 'SUN'],
    stops: [['BSB', null, '15:00'], ['PRYJ', '16:37', '16:39'], ['CNB', '18:32', '18:34'], ['NDLS', '23:00', null]],
  },
  {
    number: '12004', name: 'LKO SWARN SHATABDI', type: 'SHATABDI', runsOn: DAILY,
    stops: [['NDLS', null, '06:10'], ['GZB', '06:40', '06:42'], ['ALJN', '07:55', '07:57'], ['CNB', '11:08', '11:13'], ['LKO', '12:40', null]],
  },
  {
    number: '12003', name: 'LKO SWARN SHATABDI', type: 'SHATABDI', runsOn: DAILY,
    stops: [['LKO', null, '15:35'], ['CNB', '16:40', '16:45'], ['ALJN', '20:10', '20:12'], ['GZB', '21:28', '21:30'], ['NDLS', '22:05', null]],
  },
  {
    number: '12015', name: 'AJMER SHATABDI', type: 'SHATABDI', runsOn: DAILY,
    stops: [['NDLS', null, '06:10'], ['GGN', '06:36', '06:38'], ['RE', '07:18', '07:20'], ['AWR', '08:05', '08:07'], ['JP', '10:35', '10:45'], ['AII', '12:55', null]],
  },
  {
    number: '12016', name: 'AJMER SHATABDI', type: 'SHATABDI', runsOn: DAILY,
    stops: [['AII', null, '15:50'], ['JP', '17:40', '17:50'], ['AWR', '19:45', '19:47'], ['RE', '20:36', '20:38'], ['GGN', '21:18', '21:20'], ['NDLS', '22:40', null]],
  },
  {
    number: '12017', name: 'DEHRADUN SHATABDI', type: 'SHATABDI', runsOn: DAILY,
    stops: [['NDLS', null, '06:45'], ['MTC', '07:52', '07:54'], ['HW', '11:20', '11:25'], ['DDN', '12:50', null]],
  },
  {
    number: '12018', name: 'DEHRADUN SHATABDI', type: 'SHATABDI', runsOn: DAILY,
    stops: [['DDN', null, '17:00'], ['HW', '17:55', '18:00'], ['MTC', '20:48', '20:50'], ['NDLS', '22:40', null]],
  },
  {
    number: '12055', name: 'DDN JANSHATABDI', type: 'JAN_SHATABDI', runsOn: DAILY,
    stops: [['NDLS', null, '15:20'], ['MTC', '16:34', '16:36'], ['HW', '19:25', '19:30'], ['DDN', '21:10', null]],
  },
  {
    number: '12056', name: 'DDN NDLS JANSHATABDI', type: 'JAN_SHATABDI', runsOn: DAILY,
    stops: [['DDN', null, '05:00'], ['HW', '06:15', '06:20'], ['MTC', '08:45', '08:47'], ['NDLS', '10:45', null]],
  },
  {
    number: '22439', name: 'NDLS SVDK VANDE BHARAT', type: 'VANDE_BHARAT', runsOn: ['MON', 'WED', 'THU', 'FRI', 'SAT', 'SUN'],
    stops: [['NDLS', null, '06:00'], ['UMB', '08:10', '08:12'], ['LDH', '09:20', '09:22'], ['JAT', '12:38', '12:40'], ['SVDK', '14:00', null]],
  },
  {
    number: '22440', name: 'SVDK NDLS VANDE BHARAT', type: 'VANDE_BHARAT', runsOn: ['MON', 'WED', 'THU', 'FRI', 'SAT', 'SUN'],
    stops: [['SVDK', null, '15:00'], ['JAT', '15:58', '16:00'], ['LDH', '19:18', '19:20'], ['UMB', '20:23', '20:25'], ['NDLS', '23:00', null]],
  },
  {
    number: '12009', name: 'MMCT ADI SHATABDI', type: 'SHATABDI', runsOn: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
    stops: [['MMCT', null, '06:20'], ['BVI', '06:48', '06:50'], ['VAPI', '08:48', '08:50'], ['ST', '09:48', '09:53'], ['BRC', '11:18', '11:23'], ['ADI', '12:45', null]],
  },
  {
    number: '12010', name: 'ADI MMCT SHATABDI', type: 'SHATABDI', runsOn: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
    stops: [['ADI', null, '14:40'], ['BRC', '15:57', '16:02'], ['ST', '17:28', '17:33'], ['VAPI', '18:34', '18:36'], ['BVI', '20:43', '20:45'], ['MMCT', '21:20', null]],
  },
  {
    number: '12123', name: 'DECCAN QUEEN', type: 'SUPERFAST', runsOn: DAILY, classes: ['CC', '2S'],
    stops: [['CSMT', null, '17:10'], ['DR', '17:22', '17:24'], ['TNA', '17:44', '17:46'], ['KYN', '18:03', '18:05'], ['LNL', '19:15', '19:17'], ['PUNE', '20:25', null]],
  },
  {
    number: '12124', name: 'DECCAN QUEEN', type: 'SUPERFAST', runsOn: DAILY, classes: ['CC', '2S'],
    stops: [['PUNE', null, '07:15'], ['LNL', '08:07', '08:09'], ['KYN', '09:23', '09:25'], ['TNA', '09:40', '09:42'], ['DR', '10:02', '10:04'], ['CSMT', '10:25', null]],
  },
  {
    number: '22119', name: 'CSMT MAO TEJAS EXP', type: 'TEJAS', runsOn: ['TUE', 'WED', 'FRI', 'SAT', 'SUN'],
    stops: [['CSMT', null, '05:50'], ['DR', '06:02', '06:05'], ['TNA', '06:28', '06:30'], ['PNVL', '07:10', '07:15'], ['RN', '11:30', '11:35'], ['MAO', '14:30', null]],
  },
  {
    number: '22120', name: 'MAO CSMT TEJAS EXP', type: 'TEJAS', runsOn: ['TUE', 'WED', 'FRI', 'SAT', 'SUN'],
    stops: [['MAO', null, '15:00'], ['RN', '17:55', '18:00'], ['PNVL', '22:15', '22:20'], ['TNA', '22:58', '23:00'], ['DR', '23:25', '23:27'], ['CSMT', '23:45', null]],
  },
  {
    number: '12860', name: 'GITANJALI EXP', type: 'SUPERFAST', runsOn: DAILY, classes: ['2A', '3A', 'SL', '2S'],
    stops: [['CSMT', null, '06:00'], ['KYN', '06:50', '06:53'], ['NK', '09:15', '09:20'], ['MMR', '10:25', '10:27'], ['BSL', '12:40', '12:45'], ['NGP', '18:55', '19:05'], ['DURG', '23:10', '23:15'], ['R', '23:45', '23:50'], ['BSP', '01:55', '02:10'], ['TATA', '08:45', '08:55'], ['KGP', '10:35', '10:40'], ['HWH', '12:30', null]],
  },
  {
    number: '12859', name: 'GITANJALI EXP', type: 'SUPERFAST', runsOn: DAILY, classes: ['2A', '3A', 'SL', '2S'],
    stops: [['HWH', null, '14:05'], ['KGP', '15:55', '16:00'], ['TATA', '17:45', '17:55'], ['BSP', '00:35', '00:50'], ['R', '02:40', '02:45'], ['DURG', '03:25', '03:30'], ['NGP', '07:45', '07:55'], ['BSL', '13:55', '14:00'], ['MMR', '16:05', '16:07'], ['NK', '17:15', '17:20'], ['KYN', '19:55', '19:58'], ['CSMT', '21:05', null]],
  },
  {
    number: '12723', name: 'TELANGANA EXPRESS', type: 'SUPERFAST', runsOn: DAILY, classes: ['2A', '3A', 'SL', '2S'],
    stops: [['HYB', null, '06:00'], ['SC', '06:25', '06:30'], ['KZJ', '08:43', '08:45'], ['RDM', '10:00', '10:02'], ['BPQ', '12:20', '12:30'], ['NGP', '15:25', '15:35'], ['ET', '20:25', '20:35'], ['BPL', '22:10', '22:20'], ['VGLJ', '02:25', '02:35'], ['GWL', '03:50', '03:55'], ['AGC', '05:35', '05:40'], ['MTJ', '06:25', '06:27'], ['NDLS', '08:40', null]],
  },
  {
    number: '12724', name: 'TELANGANA EXPRESS', type: 'SUPERFAST', runsOn: DAILY, classes: ['2A', '3A', 'SL', '2S'],
    stops: [['NDLS', null, '16:00'], ['MTJ', '18:05', '18:07'], ['AGC', '18:55', '19:00'], ['GWL', '20:35', '20:40'], ['VGLJ', '22:05', '22:15'], ['BPL', '02:15', '02:25'], ['ET', '03:55', '04:05'], ['NGP', '09:10', '09:20'], ['BPQ', '12:25', '12:35'], ['RDM', '14:25', '14:27'], ['KZJ', '15:50', '15:52'], ['SC', '18:25', '18:30'], ['HYB', '19:00', null]],
  },
  {
    number: '12433', name: 'CHENNAI RAJDHANI', type: 'RAJDHANI', runsOn: ['FRI', 'SUN'],
    stops: [['MAS', null, '06:05'], ['GDR', '08:03', '08:05'], ['OGL', '09:45', '09:47'], ['BZA', '11:55', '12:05'], ['WL', '15:00', '15:02'], ['BPQ', '18:15', '18:25'], ['NGP', '21:10', '21:20'], ['BPL', '02:15', '02:25'], ['VGLJ', '05:25', '05:33'], ['GWL', '06:43', '06:45'], ['AGC', '08:18', '08:20'], ['NZM', '10:40', null]],
  },
  {
    number: '12434', name: 'CHENNAI RAJDHANI', type: 'RAJDHANI', runsOn: ['WED', 'FRI'],
    stops: [['NZM', null, '15:55'], ['AGC', '18:30', '18:35'], ['GWL', '20:05', '20:10'], ['VGLJ', '21:25', '21:33'], ['BPL', '00:45', '00:55'], ['NGP', '05:50', '06:05'], ['BPQ', '09:05', '09:15'], ['WL', '12:05', '12:07'], ['BZA', '15:20', '15:35'], ['OGL', '17:23', '17:25'], ['GDR', '19:05', '19:07'], ['MAS', '20:35', null]],
  },
  {
    number: '22691', name: 'SBC NZM RAJDHANI', type: 'RAJDHANI', runsOn: DAILY,
    stops: [['SBC', null, '20:00'], ['DMM', '22:43', '22:45'], ['ATP', '23:23', '23:25'], ['GTL', '00:35', '00:40'], ['KRNT', '02:05', '02:07'], ['KCG', '05:55', '06:05'], ['KZJ', '08:35', '08:37'], ['BPQ', '11:30', '11:40'], ['NGP', '14:15', '14:25'], ['BPL', '19:20', '19:30'], ['VGLJ', '22:40', '22:48'], ['GWL', '00:03', '00:05'], ['AGC', '01:48', '01:50'], ['NZM', '05:30', null]],
  },
  {
    number: '22692', name: 'NZM SBC RAJDHANI', type: 'RAJDHANI', runsOn: DAILY,
    stops: [['NZM', null, '20:50'], ['AGC', '23:30', '23:35'], ['GWL', '01:05', '01:10'], ['VGLJ', '02:25', '02:35'], ['BPL', '05:40', '05:50'], ['NGP', '10:50', '11:00'], ['BPQ', '13:35', '13:45'], ['KZJ', '16:30', '16:32'], ['KCG', '19:00', '19:10'], ['KRNT', '22:55', '22:57'], ['GTL', '00:30', '00:35'], ['ATP', '01:45', '01:47'], ['DMM', '02:25', '02:27'], ['SBC', '06:40', null]],
  },
  {
    number: '12007', name: 'MAS MYS SHATABDI', type: 'SHATABDI', runsOn: ['MON', 'TUE', 'THU', 'FRI', 'SAT', 'SUN'],
    stops: [['MAS', null, '06:00'], ['KPD', '07:23', '07:25'], ['SBC', '10:50', '11:00'], ['MYS', '13:00', null]],
  },
  {
    number: '12008', name: 'MYS MAS SHATABDI', type: 'SHATABDI', runsOn: ['MON', 'TUE', 'THU', 'FRI', 'SAT', 'SUN'],
    stops: [['MYS', null, '14:15'], ['SBC', '16:40', '16:50'], ['KPD', '20:05', '20:07'], ['MAS', '21:25', null]],
  },
  {
    number: '12027', name: 'SBC MAS SHATABDI', type: 'SHATABDI', runsOn: ['MON', 'WED', 'THU', 'FRI', 'SAT', 'SUN'],
    stops: [['SBC', null, '06:00'], ['KPD', '09:13', '09:15'], ['MAS', '11:00', null]],
  },
  {
    number: '12028', name: 'MAS SBC SHATABDI', type: 'SHATABDI', runsOn: ['MON', 'WED', 'THU', 'FRI', 'SAT', 'SUN'],
    stops: [['MAS', null, '17:30'], ['KPD', '18:53', '18:55'], ['SBC', '22:40', null]],
  },
  {
    number: '12623', name: 'TRIVANDRUM MAIL', type: 'SUPERFAST', runsOn: DAILY, classes: ['1A', '2A', '3A', 'SL'],
    stops: [['MAS', null, '19:45'], ['KPD', '21:23', '21:25'], ['JTJ', '22:43', '22:45'], ['SA', '00:17', '00:20'], ['ED', '01:25', '01:30'], ['CBE', '02:30', '02:35'], ['PGT', '03:40', '03:45'], ['TCR', '05:05', '05:08'], ['ERS', '06:25', '06:30'], ['KTYM', '07:45', '07:48'], ['TVC', '11:45', null]],
  },
  {
    number: '12624', name: 'CHENNAI MAIL', type: 'SUPERFAST', runsOn: DAILY, classes: ['1A', '2A', '3A', 'SL'],
    stops: [['TVC', null, '15:00'], ['KTYM', '17:48', '17:50'], ['ERS', '19:15', '19:20'], ['TCR', '20:30', '20:33'], ['PGT', '21:50', '21:55'], ['CBE', '23:05', '23:10'], ['ED', '00:25', '00:30'], ['SA', '01:30', '01:35'], ['JTJ', '03:18', '03:20'], ['KPD', '04:25', '04:27'], ['MAS', '07:05', null]],
  },
  {
    number: '20833', name: 'VSKP SC VANDE BHARAT', type: 'VANDE_BHARAT', runsOn: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
    stops: [['VSKP', null, '05:45'], ['RJY', '08:08', '08:10'], ['BZA', '09:50', '09:55'], ['KMT', '11:00', '11:01'], ['WL', '11:59', '12:00'], ['SC', '14:15', null]],
  },
  {
    number: '20834', name: 'SC VSKP VANDE BHARAT', type: 'VANDE_BHARAT', runsOn: ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'],
    stops: [['SC', null, '15:00'], ['WL', '16:35', '16:36'], ['KMT', '17:44', '17:45'], ['BZA', '19:00', '19:05'], ['RJY', '20:58', '21:00'], ['VSKP', '23:30', null]],
  },
  {
    number: '12805', name: 'JANMABHOOMI EXP', type: 'SUPERFAST', runsOn: DAILY, classes: ['CC', '2S'],
    stops: [['VSKP', null, '06:20'], ['SLO', '08:10', '08:12'], ['RJY', '08:50', '08:52'], ['EE', '10:03', '10:04'], ['BZA', '11:15', '11:25'], ['GNT', '12:12', '12:15'], ['NLDA', '14:58', '15:00'], ['SC', '17:50', '17:55'], ['LPI', '18:50', null]],
  },
  {
    number: '12806', name: 'JANMABHOOMI EXP', type: 'SUPERFAST', runsOn: DAILY, classes: ['CC', '2S'],
    stops: [['LPI', null, '06:15'], ['SC', '07:00', '07:05'], ['NLDA', '09:05', '09:07'], ['GNT', '11:50', '11:55'], ['BZA', '12:40', '12:50'], ['EE', '13:58', '13:59'], ['RJY', '15:18', '15:20'], ['SLO', '15:58', '16:00'], ['VSKP', '18:10', null]],
  },
  {
    number: '17239', name: 'SIMHADRI EXPRESS', type: 'MAIL_EXPRESS', runsOn: DAILY, classes: ['3A', 'SL', '2S'],
    stops: [['GNT', null, '21:45'], ['BZA', '22:45', '23:00'], ['EE', '00:05', '00:07'], ['RJY', '01:30', '01:35'], ['SLO', '02:15', '02:17'], ['VSKP', '05:10', null]],
  },
  {
    number: '17240', name: 'SIMHADRI EXPRESS', type: 'MAIL_EXPRESS', runsOn: DAILY, classes: ['3A', 'SL', '2S'],
    stops: [['VSKP', null, '21:55'], ['SLO', '00:15', '00:17'], ['RJY', '00:55', '01:00'], ['EE', '02:20', '02:22'], ['BZA', '04:10', '04:25'], ['GNT', '05:40', null]],
  },
  {
    number: '12841', name: 'COROMANDEL EXP', type: 'SUPERFAST', runsOn: DAILY, classes: ['2A', '3A', 'SL', '2S'],
    stops: [['SHM', null, '15:20'], ['KGP', '17:05', '17:10'], ['BLS', '18:23', '18:25'], ['BHC', '19:15', '19:17'], ['CTC', '20:28', '20:30'], ['BBS', '21:05', '21:10'], ['KUR', '21:35', '21:40'], ['BAM', '23:30', '23:35'], ['VSKP', '03:25', '03:45'], ['SLO', '06:00', '06:02'], ['RJY', '06:35', '06:40'], ['EE', '07:45', '07:46'], ['BZA', '09:35', '09:50'], ['OGL', '12:02', '12:04'], ['NLR', '13:16', '13:18'], ['GDR', '14:03', '14:05'], ['MAS', '16:50', null]],
  },
  {
    number: '12842', name: 'COROMANDEL EXP', type: 'SUPERFAST', runsOn: DAILY, classes: ['2A', '3A', 'SL', '2S'],
    stops: [['MAS', null, '08:45'], ['GDR', '10:40', '10:42'], ['NLR', '11:25', '11:27'], ['OGL', '12:43', '12:45'], ['BZA', '14:40', '14:55'], ['EE', '15:55', '15:56'], ['RJY', '17:10', '17:15'], ['SLO', '17:45', '17:47'], ['VSKP', '20:00', '20:20'], ['BAM', '23:45', '23:50'], ['KUR', '01:50', '01:55'], ['BBS', '02:15', '02:20'], ['CTC', '02:55', '03:00'], ['BHC', '04:10', '04:12'], ['BLS', '05:05', '05:07'], ['KGP', '06:30', '06:35'], ['SHM', '09:15', null]],
  },
  {
    number: '12711', name: 'PINAKINI EXP', type: 'SUPERFAST', runsOn: DAILY, classes: ['CC', '2S'],
    stops: [['BZA', null, '06:00'], ['TEL', '06:28', '06:30'], ['OGL', '07:48', '07:50'], ['NLR', '09:25', '09:27'], ['GDR', '10:12', '10:15'], ['MAS', '13:05', null]],
  },
  {
    number: '12712', name: 'PINAKINI EXP', type: 'SUPERFAST', runsOn: DAILY, classes: ['CC', '2S'],
    stops: [['MAS', null, '14:00'], ['GDR', '16:05', '16:08'], ['NLR', '16:48', '16:50'], ['OGL', '18:20', '18:22'], ['TEL', '19:43', '19:45'], ['BZA', '20:40', null]],
  },
  {
    number: '12077', name: 'MAS BZA JANSHATABDI', type: 'JAN_SHATABDI', runsOn: ['MON', 'WED', 'THU', 'FRI', 'SAT', 'SUN'],
    stops: [['MAS', null, '07:10'], ['GDR', '09:08', '09:10'], ['NLR', '09:55', '09:57'], ['OGL', '11:23', '11:25'], ['TEL', '12:48', '12:50'], ['BZA', '13:50', null]],
  },
  {
    number: '12078', name: 'BZA MAS JANSHATABDI', type: 'JAN_SHATABDI', runsOn: ['MON', 'WED', 'THU', 'FRI', 'SAT', 'SUN'],
    stops: [['BZA', null, '15:30'], ['TEL', '16:00', '16:02'], ['OGL', '17:28', '17:30'], ['NLR', '18:57', '18:59'], ['GDR', '19:43', '19:45'], ['MAS', '22:00', null]],
  },
  {
    number: '12759', name: 'CHARMINAR EXP', type: 'SUPERFAST', runsOn: DAILY, classes: ['2A', '3A', 'SL'],
    stops: [['MAS', null, '18:10'], ['GDR', '20:23', '20:25'], ['NLR', '21:10', '21:12'], ['OGL', '22:43', '22:45'], ['TEL', '00:18', '00:20'], ['GNT', '00:55', '01:05'], ['NLDA', '04:15', '04:17'], ['SC', '07:05', '07:10'], ['HYB', '07:45', null]],
  },
  {
    number: '12760', name: 'CHARMINAR EXP', type: 'SUPERFAST', runsOn: DAILY, classes: ['2A', '3A', 'SL'],
    stops: [['HYB', null, '18:00'], ['SC', '18:30', '18:35'], ['NLDA', '20:40', '20:42'], ['GNT', '23:55', '00:05'], ['TEL', '00:35', '00:37'], ['OGL', '02:03', '02:05'], ['NLR', '03:35', '03:37'], ['GDR', '04:30', '04:32'], ['MAS', '07:00', null]],
  },
  {
    number: '12763', name: 'PADMAVATI EXP', type: 'SUPERFAST', runsOn: ['TUE', 'FRI', 'SUN'], classes: ['2A', '3A', 'SL'],
    stops: [['SC', null, '17:40'], ['NLDA', '19:40', '19:42'], ['GNT', '22:45', '22:55'], ['TEL', '23:25', '23:27'], ['OGL', '00:55', '00:57'], ['NLR', '02:28', '02:30'], ['GDR', '03:20', '03:22'], ['RU', '04:40', '04:42'], ['TPTY', '05:25', null]],
  },
  {
    number: '12764', name: 'PADMAVATI EXP', type: 'SUPERFAST', runsOn: ['MON', 'WED', 'SAT'], classes: ['2A', '3A', 'SL'],
    stops: [['TPTY', null, '17:00'], ['RU', '17:20', '17:22'], ['GDR', '18:40', '18:42'], ['NLR', '19:20', '19:22'], ['OGL', '20:53', '20:55'], ['TEL', '22:23', '22:25'], ['GNT', '23:00', '23:10'], ['NLDA', '02:05', '02:07'], ['SC', '04:50', null]],
  },
];
