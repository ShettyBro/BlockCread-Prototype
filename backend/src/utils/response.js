function sendSuccess(res, data, status = 200) {
  res.status(status).json({
    success: true,
    data,
    requestId: res.req.requestId,
  });
}

module.exports = { sendSuccess };
