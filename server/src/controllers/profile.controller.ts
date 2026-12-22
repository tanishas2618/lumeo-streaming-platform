import type { RequestHandler } from "express";
import * as profileService from "../services/profile.service";
import * as parentalService from "../services/parental.service";
import { Session } from "../models/Session";

export const list: RequestHandler = async (req, res) => {
  const [profiles, session] = await Promise.all([
    profileService.listProfiles(req.auth!.userId),
    Session.findOne({
      _id: req.auth!.sessionId,
      user: req.auth!.userId,
    }).select("activeProfile"),
  ]);

  res.json({
    profiles,
    activeProfileId: session?.activeProfile?.toString() ?? null,
  });
};

export const create: RequestHandler = async (req, res) => {
  res.status(201).json({
    profile: await profileService.createProfile(req.auth!.userId, req.body),
  });
};

export const update: RequestHandler = async (req, res) => {
  res.json({
    profile: await profileService.updateProfile(
      req.auth!.userId,
      String(req.params.id),
      req.body,
    ),
  });
};

export const remove: RequestHandler = async (req, res) => {
  await profileService.deleteProfile(req.auth!.userId, String(req.params.id));
  res.status(204).end();
};

export const setParentPin: RequestHandler = async (req, res) => {
  const result = await parentalService.setParentPin(
    req.auth!.userId,
    req.body.currentPassword,
    req.body.pin,
  );

  res.json(result);
};

export const select: RequestHandler = async (req, res) => {
  const profile = await parentalService.selectProfile(
    req.auth!.userId,
    req.auth!.sessionId,
    String(req.params.id),
    req.body.pin,
  );

  res.json({
    profile,
    activeProfileId: profile.id,
  });
};
