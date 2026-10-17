import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { JWT_SECRET } from '../middleware/authMiddleware';

export const loginUser = async (req: Request, res: Response): Promise<void> => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      res.status(400).json({
        success: false,
        message: 'Invalid username or password.'
      });
      return;
    }

    const configUsername = (process.env.LOGIN_USERNAME || 'adminer').trim().toLowerCase();
    const configPassword = process.env.LOGIN_PASSWORD || 'Sh@nV!';

    const inputUser = String(username).trim().toLowerCase();
    const inputPass = String(password).trim();

    // Check against configured admin credentials from environment or secured defaults
    const isValid = inputUser === configUsername && inputPass === configPassword;

    if (isValid) {
      const payload = {
        username: inputUser,
        role: 'admin',
        name: "Vicky's Garage Admin"
      };

      const token = jwt.sign(payload, JWT_SECRET, { expiresIn: '365d' });

      res.status(200).json({
        success: true,
        message: 'Login successful',
        user: payload,
        token
      });
    } else {
      res.status(401).json({
        success: false,
        message: 'Invalid username or password.'
      });
    }
  } catch (error) {
    console.error('Error during login authentication:', error);
    res.status(500).json({
      success: false,
      message: 'Server error during authentication'
    });
  }
};
