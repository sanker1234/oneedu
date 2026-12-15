const bcrypt = require('bcryptjs');

const hashPasswordBeforeSave = async function () {
    if (!this.isModified('password')) {
        return;
    }

    const salt = await bcrypt.genSalt(10);
    this.password = await bcrypt.hash(this.password, salt);
};

module.exports = { hashPasswordBeforeSave };
