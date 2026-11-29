const express = require("express");
const router = express.Router();
const {
    handleGeminiStatus,
    handleStudyAnalyze,
    handleStudyFollowUp,
    handleStudyAudio
} = require("../controllers/geminiController");

router.get("/status", handleGeminiStatus);
router.post("/study-analyze", handleStudyAnalyze);
router.post("/study-followup", handleStudyFollowUp);
router.post("/study-audio", handleStudyAudio);

module.exports = router;
