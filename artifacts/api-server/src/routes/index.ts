import { Router, type IRouter } from "express";
import healthRouter from "./health";
import mobileRouter from "./mobile";
import voiceWasteRouter from "./voice-waste";

const router: IRouter = Router();

router.use(healthRouter);
router.use("/mobile", mobileRouter);
router.use("/mobile/voice", voiceWasteRouter);

export default router;
