function LoginValidation (values) {
    let error = {}
    const email_pattern = /^(([^<>()[\]\\.,;:\s@"]+(\.[^<>()[\]\\.,;:\s@"]+)*)|(".+"))@((\[[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\])|(([a-zA-Z\-0-9]+\.)+[a-zA-Z]{2,}))$/;

    if (values.email === "") {
        error.email = "Cần nhập Email"
    } else if (!email_pattern.test(values.email)) {
        error.email = "Sai định dạng email"
    } 

    if ( values.password === "") {
        error.password = "Cần nhập mật khẩu"
    }

    return error
}

export default LoginValidation
