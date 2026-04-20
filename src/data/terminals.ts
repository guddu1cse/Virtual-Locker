/**
 * Hardcoded terminal and locker data from production database.
 * This is the single source of truth for the virtual terminal simulator.
 */

export interface HardcodedLocker {
  id: string;
  lockerNumber: number;
  lockerName: string;
  row: number;
  col: number;
  rowSpan: number;
  colSpan: number;
  size: string;
  isScreen: boolean; // Screen panels are non-interactive
}

export interface HardcodedTerminal {
  id: string;
  terminalCode: string;
  locPin: string;
  activeConnection?: string;
  lockers: HardcodedLocker[];
}

export const TERMINALS: HardcodedTerminal[] = [
  {
    id: "cb32bb4d-b671-4b44-95fb-10053e076e6d",
    terminalCode: "TUCKITTEST001",
    locPin: "9999",
    activeConnection: "WIFI",
    lockers: [
      { id: "04aee87b-62b6-4c2b-9261-dcdc7ff25c92", lockerNumber: 2, lockerName: "D0135", row: 2, col: 0, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "f0001500-8be5-4303-a65d-8de91895e771", lockerNumber: 7, lockerName: "D0140", row: 7, col: 0, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "dfb47164-ee8c-49e4-ac2a-646974f5faf6", lockerNumber: 15, lockerName: "D0148", row: 4, col: 2, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "b2e5e94b-14cd-48b8-968b-1bd57be94fba", lockerNumber: 36, lockerName: "D0169", row: 3, col: 8, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "ab483fcc-b5ac-4d94-8f92-8dd06e3a3591", lockerNumber: 0, lockerName: "D0133", row: 0, col: 0, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "0a0fc5d2-11c8-454d-b813-76c9f54b1378", lockerNumber: 18, lockerName: "D0151", row: 7, col: 2, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "1db044a1-861d-405a-adba-3ae69e6ea098", lockerNumber: 6, lockerName: "D0139", row: 6, col: 0, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "78342917-36f3-4c6f-b605-9b2d65029ca0", lockerNumber: 11, lockerName: "D0144", row: 0, col: 2, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "d614e82e-4e67-4402-bbc2-7ac985043e91", lockerNumber: 12, lockerName: "D0145", row: 1, col: 2, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "d29ff3f6-d437-4d16-aefd-5cf83084a643", lockerNumber: 17, lockerName: "D0150", row: 6, col: 2, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "ea7585c2-dbc3-4d53-a73f-9e3c53cc3cce", lockerNumber: 14, lockerName: "D0147", row: 3, col: 2, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "5199e0fb-df6d-433d-8399-108ba39ac6ed", lockerNumber: 22, lockerName: "D0155", row: 0, col: 6, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "30d2e681-4196-4a9b-bebf-29d13180d9c8", lockerNumber: 23, lockerName: "D0156", row: 1, col: 6, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "7a29f3f4-b745-49d3-afeb-894f3ede72e7", lockerNumber: 25, lockerName: "D0158", row: 3, col: 6, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "065ff737-871f-4477-8d73-51d8de7c1007", lockerNumber: -1, lockerName: "Screen", row: 2, col: 4, rowSpan: 2, colSpan: 2, size: "MB", isScreen: true },
      { id: "a6c2e98b-4d36-4b24-b20a-7a584ac8f28b", lockerNumber: 19, lockerName: "D0152", row: 8, col: 2, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "216cc0c1-073d-4b85-b8eb-38256ce39418", lockerNumber: 33, lockerName: "D0166", row: 0, col: 8, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "d9661824-1cf4-48cb-a693-b5e1b0451e03", lockerNumber: 34, lockerName: "D0167", row: 1, col: 8, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "dc33c7be-3ae2-4bff-979d-c2c296ee318f", lockerNumber: 35, lockerName: "D0168", row: 2, col: 8, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "d1458be0-3028-47f1-86f8-a83aa1b0ec68", lockerNumber: 5, lockerName: "D0138", row: 5, col: 0, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "316974ad-f844-4ab0-9439-db618f60c016", lockerNumber: 1, lockerName: "D0134", row: 1, col: 0, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "88bd7164-eaef-4588-b69d-cd82efad3598", lockerNumber: 3, lockerName: "D0136", row: 3, col: 0, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "3e7132cd-2846-49f3-a952-65e3d071ebed", lockerNumber: 4, lockerName: "D0137", row: 4, col: 0, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "2e749a23-9dd3-4b5c-84c4-676222fda996", lockerNumber: 13, lockerName: "D0146", row: 2, col: 2, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "b5f9b6f3-aa25-4d35-a190-5043104aefad", lockerNumber: 16, lockerName: "D0149", row: 5, col: 2, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "fe3bcf0a-c28f-4aa3-b853-6ff474bdf81d", lockerNumber: 8, lockerName: "D0141", row: 8, col: 0, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "51382eb6-211c-476d-b7ad-47fcf4eac72f", lockerNumber: 9, lockerName: "D0142", row: 9, col: 0, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "3904f13d-8bbb-4e54-b82a-b8d5bb5adfec", lockerNumber: 10, lockerName: "D0143", row: 10, col: 0, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "70248ca9-e5cf-4012-a0bd-356b25921b23", lockerNumber: 20, lockerName: "D0153", row: 9, col: 2, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "aa29dae7-baaa-4469-98dc-2563fb22b05e", lockerNumber: 21, lockerName: "D0154", row: 10, col: 2, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "94276df1-9fbf-414a-acf3-f7ee65b72be4", lockerNumber: 24, lockerName: "D0157", row: 2, col: 6, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "c650cd6b-9505-4aaf-9498-6f629f4ac914", lockerNumber: 29, lockerName: "D0162", row: 7, col: 6, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "4ab3060d-df71-4dae-a55c-615874db44c6", lockerNumber: 30, lockerName: "D0163", row: 8, col: 6, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "527f5bb1-d9bd-42bd-8bc1-d52fa9bfc1fc", lockerNumber: 31, lockerName: "D0164", row: 9, col: 6, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "f2bb3d3c-4098-4d75-ab6a-2ce92f9710c8", lockerNumber: 28, lockerName: "D0161", row: 6, col: 6, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "7035c9fe-74b4-4e3e-9f1a-0ac85a1a68bc", lockerNumber: 32, lockerName: "D0165", row: 10, col: 6, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "7e2347ab-f4e0-4290-9471-3f5fe4afc6e6", lockerNumber: 26, lockerName: "D0159", row: 4, col: 6, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "a2939157-fc76-4f44-92b4-8cc094610c52", lockerNumber: 27, lockerName: "D0160", row: 5, col: 6, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "d398da4f-4ec0-4da9-8c80-5d305b8c0f39", lockerNumber: 37, lockerName: "D0170", row: 4, col: 8, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "711a9aa5-19f3-498d-a9f4-fb9cd7df8561", lockerNumber: 38, lockerName: "D0171", row: 5, col: 8, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "d192acf6-005c-4d45-8b85-72bc41c52452", lockerNumber: 39, lockerName: "D0172", row: 6, col: 8, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "e1175b84-394c-416c-a853-01abcb79855a", lockerNumber: 40, lockerName: "D0173", row: 7, col: 8, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "21bad379-6c66-4102-8c03-54f07241459a", lockerNumber: 41, lockerName: "D0174", row: 8, col: 8, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "83effad1-c435-4871-9259-88e29a1d5260", lockerNumber: 42, lockerName: "D0175", row: 9, col: 8, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
      { id: "bcfd891e-2bbf-4b47-bfe2-b98ce1da80f7", lockerNumber: 43, lockerName: "D0176", row: 10, col: 8, rowSpan: 1, colSpan: 2, size: "MB", isScreen: false },
    ],
  },
  {
    id: "33333333-3333-3333-3333-333333333333",
    terminalCode: "PNX001",
    locPin: "1001",
    activeConnection: "WIFI",
    lockers: [
      { id: "77777777-7777-7777-7777-777777777771", lockerNumber: 1, lockerName: "S1", row: 1, col: 0, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "77777777-7777-7777-7777-777777777772", lockerNumber: 2, lockerName: "S2", row: 1, col: 1, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "77777777-7777-7777-7777-777777777773", lockerNumber: 3, lockerName: "M3", row: 1, col: 2, rowSpan: 2, colSpan: 1, size: "M", isScreen: false },
      { id: "77777777-7777-7777-7777-777777777774", lockerNumber: 4, lockerName: "S4", row: 1, col: 3, rowSpan: 2, colSpan: 1, size: "S", isScreen: false },
      { id: "77777777-7777-7777-7777-777777777775", lockerNumber: 5, lockerName: "S5", row: 2, col: 0, rowSpan: 2, colSpan: 2, size: "S", isScreen: false },
    ],
  },
  {
    id: "ea8f408b-b606-4365-8c3d-d847284d1de8",
    terminalCode: "TEST-KA-02",
    locPin: "2002",
    activeConnection: "WIFI",
    lockers: [
      { id: "3de32b88-ebf1-4690-99bd-a93327882312", lockerNumber: 0, lockerName: "Screen", row: 0, col: 1, rowSpan: 1, colSpan: 2, size: "SC", isScreen: true },
      { id: "245646be-ce43-4a1d-9603-4939345cf606", lockerNumber: 1, lockerName: "101", row: 1, col: 0, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "b83d2c6b-dd71-473e-a909-041d1135f992", lockerNumber: 2, lockerName: "102", row: 1, col: 1, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "b8928c43-7970-4313-81f0-7163f85e360d", lockerNumber: 3, lockerName: "201", row: 1, col: 2, rowSpan: 2, colSpan: 1, size: "M", isScreen: false },
      { id: "e70087b7-d147-43e2-8c1f-4b336a1d10de", lockerNumber: 4, lockerName: "202", row: 1, col: 3, rowSpan: 2, colSpan: 1, size: "M", isScreen: false },
      { id: "d5a6c168-cf89-42d8-8c6b-c022af013ba1", lockerNumber: 5, lockerName: "301", row: 2, col: 0, rowSpan: 2, colSpan: 2, size: "L", isScreen: false },
    ],
  },
  {
    id: "4297b02d-c339-4c24-bfb0-d8dba1d70b8b",
    terminalCode: "TEST-KA-03",
    locPin: "2003",
    activeConnection: "WIFI",
    lockers: [
      { id: "ae605200-a68d-4608-a504-1632f0fb7d4b", lockerNumber: 0, lockerName: "Screen", row: 0, col: 1, rowSpan: 1, colSpan: 2, size: "SC", isScreen: true },
      { id: "24c6917f-d8eb-4481-89a9-9d28b979896b", lockerNumber: 1, lockerName: "101", row: 1, col: 0, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "13452da6-ea6c-4595-b585-b00b76e8ae5e", lockerNumber: 2, lockerName: "102", row: 1, col: 1, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "d4dd8feb-4976-4f4d-990c-a452476f2da2", lockerNumber: 3, lockerName: "201", row: 1, col: 2, rowSpan: 2, colSpan: 1, size: "M", isScreen: false },
      { id: "bfc23c67-9efb-4014-b1cf-4eed43c26d3a", lockerNumber: 4, lockerName: "202", row: 1, col: 3, rowSpan: 2, colSpan: 1, size: "M", isScreen: false },
      { id: "29370e38-d4f0-478b-aa9d-0fd150ef9b29", lockerNumber: 5, lockerName: "301", row: 2, col: 0, rowSpan: 2, colSpan: 2, size: "L", isScreen: false },
    ],
  },
  {
    id: "e5df4d3a-30f3-4b76-9917-ce2b51a104ef",
    terminalCode: "TEST-MH-01",
    locPin: "3001",
    activeConnection: "WIFI",
    lockers: [
      { id: "c80353c5-0201-451e-947b-1bc64799ea03", lockerNumber: 0, lockerName: "Screen", row: 0, col: 1, rowSpan: 1, colSpan: 2, size: "SC", isScreen: true },
      { id: "54017cd9-206e-4ee8-9e6c-7e64576cf523", lockerNumber: 1, lockerName: "101", row: 1, col: 0, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "979bcb6e-6425-4837-9623-ffb7efbd8515", lockerNumber: 2, lockerName: "102", row: 1, col: 1, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "e842fa67-17bf-48f4-8ee5-3b75efc4631c", lockerNumber: 3, lockerName: "201", row: 1, col: 2, rowSpan: 2, colSpan: 1, size: "M", isScreen: false },
      { id: "707950f4-7959-4ec8-8819-0093258e62d6", lockerNumber: 4, lockerName: "202", row: 1, col: 3, rowSpan: 2, colSpan: 1, size: "M", isScreen: false },
      { id: "1a77802b-39c6-49b7-be48-25851a48a87c", lockerNumber: 5, lockerName: "301", row: 2, col: 0, rowSpan: 2, colSpan: 2, size: "L", isScreen: false },
    ],
  },
  {
    id: "281374db-2ef2-49bb-b1ec-bf567f8cbf17",
    terminalCode: "TEST-MH-02",
    locPin: "3002",
    activeConnection: "WIFI",
    lockers: [
      { id: "43827a5e-dd7a-4949-bd02-847a9b38ecf7", lockerNumber: 0, lockerName: "Screen", row: 0, col: 1, rowSpan: 1, colSpan: 2, size: "SC", isScreen: true },
      { id: "c9db9151-7069-467a-b31b-578d510a747a", lockerNumber: 1, lockerName: "101", row: 1, col: 0, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "dbf4706b-507e-473f-bb37-a8e759197519", lockerNumber: 2, lockerName: "102", row: 1, col: 1, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "fbeb00ef-9300-4054-84bc-69e47219f90e", lockerNumber: 3, lockerName: "201", row: 1, col: 2, rowSpan: 2, colSpan: 1, size: "M", isScreen: false },
      { id: "06a9e0d5-0be1-4537-a154-d10d8484f2f9", lockerNumber: 4, lockerName: "202", row: 1, col: 3, rowSpan: 2, colSpan: 1, size: "M", isScreen: false },
      { id: "b131b0e5-3f3d-4177-8d2f-8007ae05a0ef", lockerNumber: 5, lockerName: "301", row: 2, col: 0, rowSpan: 2, colSpan: 2, size: "L", isScreen: false },
    ],
  },
  {
    id: "7c2d271c-179d-46f6-bc9e-929ed95ff49b",
    terminalCode: "TEST-KA-01",
    locPin: "2001",
    activeConnection: "WIFI",
    lockers: [
      { id: "89d0846f-b99c-4f42-8711-99d2ed225103", lockerNumber: 0, lockerName: "Screen", row: 0, col: 1, rowSpan: 1, colSpan: 2, size: "SC", isScreen: true },
      { id: "c8f39fad-8652-4509-9b8d-cb19ab19213f", lockerNumber: 1, lockerName: "101", row: 1, col: 0, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "e3158c39-c86c-4600-b68a-8bf3a479783c", lockerNumber: 2, lockerName: "102", row: 1, col: 1, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "a82a0fa7-f3d0-4e7e-9634-c4c1170f6353", lockerNumber: 3, lockerName: "201", row: 1, col: 2, rowSpan: 2, colSpan: 1, size: "M", isScreen: false },
      { id: "e1374ee4-45af-4b04-89d4-5623bc1c28d3", lockerNumber: 4, lockerName: "202", row: 1, col: 3, rowSpan: 2, colSpan: 1, size: "M", isScreen: false },
      { id: "c8159320-6e31-46b8-b53e-0c709fe555f2", lockerNumber: 5, lockerName: "301", row: 2, col: 0, rowSpan: 2, colSpan: 2, size: "L", isScreen: false },
    ],
  },
  {
    id: "fb9b7572-c1fc-4d2a-bfd0-7090ee400b0a",
    terminalCode: "TEST-DL-01",
    locPin: "4001",
    activeConnection: "WIFI",
    lockers: [
      { id: "37402f57-4e03-437d-acc6-284a005cd2bf", lockerNumber: 0, lockerName: "Screen", row: 0, col: 1, rowSpan: 1, colSpan: 2, size: "SC", isScreen: true },
      { id: "18da0e03-a36b-47da-99b1-2c4b2af33797", lockerNumber: 1, lockerName: "101", row: 1, col: 0, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "2d638714-b9e7-4f48-b3c0-e3a9486ed5a8", lockerNumber: 2, lockerName: "102", row: 1, col: 1, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "81e3b8b7-a10f-4a02-ae07-f4a46bb32ff7", lockerNumber: 3, lockerName: "201", row: 1, col: 2, rowSpan: 2, colSpan: 1, size: "M", isScreen: false },
      { id: "0d21089d-4bc4-4c4b-9620-b04b4f31d398", lockerNumber: 4, lockerName: "202", row: 1, col: 3, rowSpan: 2, colSpan: 1, size: "M", isScreen: false },
      { id: "1255e8d0-1914-4364-a1b7-ce93935f6a1b", lockerNumber: 5, lockerName: "301", row: 2, col: 0, rowSpan: 2, colSpan: 2, size: "L", isScreen: false },
    ],
  },
  {
    id: "4a247f7e-f9da-46ab-b39a-90c9e76f52d5",
    terminalCode: "TEST-DL-02",
    locPin: "4002",
    activeConnection: "WIFI",
    lockers: [
      { id: "476bc228-0bce-4b53-98a5-79d6089ea151", lockerNumber: 0, lockerName: "Screen", row: 0, col: 1, rowSpan: 1, colSpan: 2, size: "SC", isScreen: true },
      { id: "dbbddcb3-71d5-4209-b86d-535be78a31f8", lockerNumber: 1, lockerName: "101", row: 1, col: 0, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "9adc5f90-6c89-4b99-88cc-87ebc89382a5", lockerNumber: 2, lockerName: "102", row: 1, col: 1, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "0f745982-7b7e-4ef0-bcc9-bb639981fe79", lockerNumber: 3, lockerName: "201", row: 1, col: 2, rowSpan: 2, colSpan: 1, size: "M", isScreen: false },
      { id: "ce4fe9d2-0008-4897-9a07-bfe2d2832b35", lockerNumber: 4, lockerName: "202", row: 1, col: 3, rowSpan: 2, colSpan: 1, size: "M", isScreen: false },
      { id: "468491f0-d591-42c6-a3e3-e571d7488815", lockerNumber: 5, lockerName: "301", row: 2, col: 0, rowSpan: 2, colSpan: 2, size: "L", isScreen: false },
    ],
  },
  {
    id: "889b900d-51c9-4faf-9da2-dabed2eda373",
    terminalCode: "TEST-TN-01",
    locPin: "5001",
    activeConnection: "WIFI",
    lockers: [
      { id: "88175fad-8197-482e-94c9-d5e023b59c52", lockerNumber: 0, lockerName: "Screen", row: 0, col: 1, rowSpan: 1, colSpan: 2, size: "SC", isScreen: true },
      { id: "aee07b7e-8f90-473a-a820-e48007c78492", lockerNumber: 1, lockerName: "101", row: 1, col: 0, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "69fec000-8cfd-48b3-b2ba-1e2c2ba3c568", lockerNumber: 2, lockerName: "102", row: 1, col: 1, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "98cfcaac-3e3a-4d06-91af-a15267d70d3e", lockerNumber: 3, lockerName: "201", row: 1, col: 2, rowSpan: 2, colSpan: 1, size: "M", isScreen: false },
      { id: "0b57b8a9-4e1e-4c85-b7fa-6673b23982d7", lockerNumber: 4, lockerName: "202", row: 1, col: 3, rowSpan: 2, colSpan: 1, size: "M", isScreen: false },
      { id: "d5862bd3-5592-45d7-b839-c3069d6c6845", lockerNumber: 5, lockerName: "301", row: 2, col: 0, rowSpan: 2, colSpan: 2, size: "L", isScreen: false },
    ],
  },
  {
    id: "deda882c-a318-4ef8-ad80-b0d298d98dc4",
    terminalCode: "TEST-TN-02",
    locPin: "5002",
    activeConnection: "WIFI",
    lockers: [
      { id: "3fd03f40-949f-473f-9513-f3ceb1305145", lockerNumber: 0, lockerName: "Screen", row: 0, col: 1, rowSpan: 1, colSpan: 2, size: "SC", isScreen: true },
      { id: "7ba62993-9729-4cf6-983e-c221592f2e74", lockerNumber: 1, lockerName: "101", row: 1, col: 0, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "ef984217-74d4-4c7f-a363-68ac217b9788", lockerNumber: 2, lockerName: "102", row: 1, col: 1, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "c668299a-1e60-40f6-bad8-c47d564e8cab", lockerNumber: 3, lockerName: "201", row: 1, col: 2, rowSpan: 2, colSpan: 1, size: "M", isScreen: false },
      { id: "70806b5f-c2f1-4452-9b85-1d8a2d185e95", lockerNumber: 4, lockerName: "202", row: 1, col: 3, rowSpan: 2, colSpan: 1, size: "M", isScreen: false },
      { id: "967bdae2-1481-4501-9cad-8ec66b826eb4", lockerNumber: 5, lockerName: "301", row: 2, col: 0, rowSpan: 2, colSpan: 2, size: "L", isScreen: false },
    ],
  },
  {
    id: "9c51584e-5c60-452d-9d51-f80cd2670619",
    terminalCode: "TEST-MH-03",
    locPin: "3003",
    activeConnection: "WIFI",
    lockers: [
      { id: "2a16665e-5e18-4bd7-8731-c3e2f850e861", lockerNumber: 0, lockerName: "Screen", row: 0, col: 1, rowSpan: 1, colSpan: 2, size: "SC", isScreen: true },
      { id: "4f1be69a-9224-4842-b223-df6f8d89b291", lockerNumber: 1, lockerName: "101", row: 1, col: 0, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "b87aa6f6-5a88-42df-8624-73500cdadac1", lockerNumber: 2, lockerName: "102", row: 1, col: 1, rowSpan: 1, colSpan: 1, size: "S", isScreen: false },
      { id: "4d8d68fa-868f-40a0-ae94-35232a4b9d7e", lockerNumber: 3, lockerName: "201", row: 1, col: 2, rowSpan: 2, colSpan: 1, size: "M", isScreen: false },
      { id: "d283f4b0-9ad7-4a7f-b3a0-2bf4a917e12b", lockerNumber: 4, lockerName: "202", row: 1, col: 3, rowSpan: 2, colSpan: 1, size: "M", isScreen: false },
      { id: "1aef6832-c6ea-46f6-9ae7-8bff249bdccc", lockerNumber: 5, lockerName: "301", row: 2, col: 0, rowSpan: 2, colSpan: 2, size: "L", isScreen: false },
    ],
  },
];
