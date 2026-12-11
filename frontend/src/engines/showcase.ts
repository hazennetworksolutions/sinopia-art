import { chain } from "@/config/chain";

/**
 * Curated seeds for the home page: the most striking outputs of each platform
 * engine, the same pieces as the Sinopia intro video (seed = sha256("hazen-intro|<engine>|<i>"),
 * picked by eye). Seeds only: every tile is still drawn by the engine (this site's
 * copy first, then core.RenderWith on chain with TokenID "0"), so nothing here is a
 * stored image. Keyed by adapter name (`<namespace>/engines/<name>`).
 */
export const SHOWCASE_SEEDS: Readonly<Record<string, readonly string[]>> = {
  sima: [
    "b8ab02da380479af0accacf539cb65b7052e285c36b7bb230b31a64ca0d218af",
    "7ca1557244a4ffa71cf8a5ae5c84de964eb23fd967849913fd3c0b295e347bf7",
    "d0866f114e1d7da1e5f479273cd12d74e4b9a3830c37fc7a17220cbc71ce350e",
  ],
  kilimv2: [
    "c6fc510daeeaad8877657c8eb7ce5f22ec1da4c8d47fd881a1a4b4591abbb563",
    "d50ac83e554c7183599870d64ee92a10ff878de6bf4bf4e39b5a5ba270212671",
    "dde1bf1e912b51c6198c3556e4eaf20a425f5b68fdadd46b10f5ea517d7c5f59",
  ],
  ebru: [
    "01c091c267f476064001e514c958030048654c0ea5a9e03a54e4939f2f8c60ff",
    "e39fa0cacdb33f295a5b1c1a518cb11861e0e0c648f4b7917e9fcf5d02670806",
    "8bc0365f2748781033daf075a5c8435b49cebd552d1e9c4539986d33dcfda48b",
  ],
  giornatev2: [
    "7b0a76c2b87f68d013f0db82bb916710a3cd78fbd3e4abbe036d18ace57c6983",
    "2ed36908f9b83c8aaa588c84715b1cc379a528b8f9343717268808679e264298",
    "230cefd1b5a4918506b1ca0960e7c75374675e4850093cb889ca9675182b7210",
  ],
  stratav2: [
    "c4c568127436136910bb5867aef0e24c9b13722b61dfa937eee7f64582a70571",
    "6e011fb266d598abccc9b8f46ec62107490f0dc52178d0513cc985f6ae759b29",
    "4fa83be4fbb65780f943e06cbd38bae0e9a04485918f557e4843ede371223b75",
  ],
  rubricav2: [
    "fbb7437dffab7cdd374a64c2a486bbef0c4ec9d2c132247d59e4a2d9b033100d",
    "3ec6abaabcc2ea54438dbbe9fb1d52235c08ed5c00caa38d6f0dfd7436776514",
    "9ac332a153a399448065c02173ff0105ccfeba229955fdfe03145d3ea33fb27b",
  ],
  cantierev2: [
    "37eb5b041b5a370e1208a2659eb3ffe6b033edbfbb5f719025a74b902ff3a3be",
    "3065ac800d3285a4c1ce14eddaeae47f235456cd896f6950f86febcac8739505",
    "73b79e9f9b1cc3e14c4dc83d3df35454c22fc4be4724040df340f6e20cf124e1",
  ],
  pafta: [
    "f711933e8df6f8681dd8e835e7f952efaff3b4bac25ebe756e6d81f5bfcd3308",
    "be968210bb331da831c77baf816ca4afe8f169b941541038b27e5ace981e695c",
    "1407b4a678853a7f16af782b7b4cb304fd1320f6a2ecdabf96754c8f2dd75dec",
  ],
  katman: [
    "fb0576b9e410ac6760851693c58cf60ecb82253f7cb0a71426d184fcbc8b6a18",
    "c904dddf9acd901b1cd83c8db0f67797f2fa54a110f6fd92f7228777d03e2a3e",
    "e6ff06648e59ed9067bc62c0dd485f573930d27aae8d0c4104cec1ce754da613",
  ],
  cinar: [
    "b5afb68e111b57f2859d95ce613487a975d89c3f9c1fa207e262f5617b419fbe",
  ],
};

/** The engine's showcase seeds by adapter name; empty when none were picked. A profile alias (mainnet) uses its twin's seeds. */
export const showcaseSeeds = (name: string): readonly string[] =>
  SHOWCASE_SEEDS[chain.engineAliases[name]?.twin ?? name] ?? [];
