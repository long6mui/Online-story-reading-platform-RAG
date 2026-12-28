function RegisterValidation (values) {
    let error = {}
    const email_pattern = /^(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;

    if (values.name === "") {
        error.name = "Cần nhập tên đăng nhập"
    } 

    if (values.email === "") {
        error.email = "Cần nhập Email"
    } else if (!email_pattern.test(values.email)) {
        error.email = "Sai định dạng email"
    } 

    if ( values.password === "") {
        error.password = "Cần nhập mật khẩu"
    } else if (values.password.length < 8 || values.password.length > 72) {
        error.password = "Mật khẩu phải có 8-72 ký tự"
    } 

    if (values.confirmPassword === "") {
        error.confirmPassword = "Cần nhập lại mật khẩu";
    } else if (values.confirmPassword !== values.password) {
        error.confirmPassword = "Mật khẩu xác nhận không khớp";
    }

    if (!values.termsAccepted) {
        error.termsAccepted = "Bạn cần đồng ý với điều khoản dịch vụ";
    }

    return error
}

export default RegisterValidation
