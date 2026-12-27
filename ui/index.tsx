import { defineUi } from "@matter/sdk/window";
import { createBlackHole } from "./blackhole-art.ts";
import { createCloudSea } from "./cloudsea-art.ts";
import { createEarthrise } from "./earthrise-art.ts";
import { createFarShore } from "./farshore-art.ts";
import { createHotSpring } from "./hotspring-art.ts";
import { createUnderIce } from "./ice-art.ts";
import { SceneStage } from "./SceneStage.tsx";
import { createSun } from "./sun-art.ts";
import "./styles.css";

export default defineUi({
  backgrounds: {
    "far-shore": (props) => <SceneStage make={createFarShore} {...props} />,
    "cloud-sea": (props) => <SceneStage make={createCloudSea} {...props} />,
    "under-the-ice": (props) => <SceneStage make={createUnderIce} {...props} />,
    "black-hole": (props) => <SceneStage make={createBlackHole} {...props} />,
    earthrise: (props) => <SceneStage make={createEarthrise} {...props} />,
    "hot-spring": (props) => <SceneStage make={createHotSpring} {...props} />,
    sun: (props) => <SceneStage make={createSun} {...props} />,
  },
});
